'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, errorMessage } from '@/lib/api';

// --- Rooms Actions ---

export async function createRoomTypeSetting(fd: FormData) {
  let error: string | null = null;
  try {
    await api('/hotel/room-types', {
      method: 'POST',
      body: JSON.stringify({
        name: fd.get('name'),
        baseRate: fd.get('baseRate'),
        hourlyRate: fd.get('hourlyRate') || undefined,
        capacity: fd.get('capacity') || 2,
        description: fd.get('description') || undefined,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  revalidatePath('/dashboard');
  if (error) {
    redirect(`/settings?tab=rooms&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=rooms&ok=Room+type+created+successfully');
}

export async function createRoomSetting(fd: FormData) {
  let error: string | null = null;
  try {
    await api('/hotel/rooms', {
      method: 'POST',
      body: JSON.stringify({
        roomTypeId: fd.get('roomTypeId'),
        number: fd.get('number'),
        floor: fd.get('floor') || 0,
        baseRate: fd.get('baseRate') || undefined,
        hourlyRate: fd.get('hourlyRate') || undefined,
        lockType: fd.get('lockType') || 'both',
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  revalidatePath('/dashboard');
  if (error) {
    redirect(`/settings?tab=rooms&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=rooms&ok=Room+created+successfully');
}

export async function updateRoomTypeSetting(fd: FormData) {
  let error: string | null = null;
  const hourlyRate = String(fd.get('hourlyRate') ?? '').trim();
  const description = String(fd.get('description') ?? '').trim();
  try {
    await api(`/hotel/room-types/${fd.get('id')}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: fd.get('name'),
        baseRate: Number(fd.get('baseRate')),
        hourlyRate: hourlyRate === '' ? null : Number(hourlyRate),
        capacity: Number(fd.get('capacity')),
        description: description || null,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  if (error) {
    redirect(`/settings?tab=rooms&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=rooms&ok=Room+type+updated+successfully');
}

// --- Bank UPI Settings ---

export async function updateUpiSetting(fd: FormData) {
  const upiId = String(fd.get('upiId') ?? '').trim().toLowerCase();
  const upiMerchantName = String(fd.get('upiMerchantName') ?? '').trim() || undefined;
  let error: string | null = null;
  try {
    await api('/hotel/upi-settings', {
      method: 'PATCH',
      body: JSON.stringify({ upiId, upiMerchantName }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/billing');
  if (error) {
    redirect(`/settings?tab=payments&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=payments&ok=Receiver+UPI+ID+updated+successfully');
}

// --- Key Access Policy & Lock System Settings ---

export async function updateKeySystemSetting(fd: FormData) {
  const keySystemMode = String(fd.get('keySystemMode') ?? 'hybrid');
  const enableMobileQr = fd.get('enableMobileQr') === 'on';
  let error: string | null = null;
  try {
    await api('/hotel/keycards/settings', {
      method: 'PATCH',
      body: JSON.stringify({ keySystemMode, enableMobileQr }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/keycards');
  if (error) {
    redirect(`/settings?tab=keycards&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=keycards&ok=Key+access+policy+and+lock+settings+updated+successfully');
}

// --- POS Terminals Settings ---

export async function createPosTerminalSetting(fd: FormData) {
  const name = String(fd.get('name') ?? '').trim();
  const terminalId = String(fd.get('terminalId') ?? '').trim();
  const merchantId = String(fd.get('merchantId') ?? '').trim() || undefined;
  const provider = String(fd.get('provider') ?? 'pine_labs');
  const connectionType = String(fd.get('connectionType') ?? 'cloud_lan');
  const ipAddress = String(fd.get('ipAddress') ?? '').trim() || undefined;
  const port = parseInt(String(fd.get('port') ?? '8080'), 10) || 8080;
  const isDefault = fd.get('isDefault') === 'on';
  const liveMode = fd.get('liveMode') === 'on';
  const apiKey = String(fd.get('apiKey') ?? '').trim() || undefined;
  const webhookSecret = String(fd.get('webhookSecret') ?? '').trim() || undefined;

  let error: string | null = null;
  try {
    await api('/hotel/pos/terminals', {
      method: 'POST',
      body: JSON.stringify({
        name,
        terminalId,
        merchantId,
        provider,
        connectionType,
        ipAddress,
        port,
        isDefault,
        liveMode,
        apiKey,
        webhookSecret,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/billing');
  if (error) {
    redirect(`/settings?tab=payments&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=payments&ok=POS+machine+registered+successfully');
}

// --- Channel Manager Settings ---

export async function saveChannelConnectionSetting(fd: FormData) {
  const channelKey = String(fd.get('channelKey') ?? '').trim();
  const channelName = String(fd.get('channelName') ?? '').trim();
  const hotelCode = String(fd.get('hotelCode') ?? '').trim();
  const apiKey = String(fd.get('apiKey') ?? '').trim();
  const apiSecret = String(fd.get('apiSecret') ?? '').trim();
  const commissionRate = Number(fd.get('commissionRate') ?? 15);
  const syncMode = String(fd.get('syncMode') ?? 'two_way').trim();
  const isActive = fd.get('isActive') === 'on' || fd.get('isActive') === 'true';

  let error: string | null = null;
  try {
    await api(`/hotel/channels/${channelKey}`, {
      method: 'POST',
      body: JSON.stringify({
        channelKey,
        channelName,
        hotelCode,
        apiKey: apiKey || undefined,
        apiSecret: apiSecret || undefined,
        commissionRate,
        syncMode,
        isActive,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/channel-manager');
  revalidatePath('/room-calendar');
  if (error) {
    redirect(`/settings?tab=channels&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=channels&ok=OTA+channel+connection+saved+successfully');
}

// --- Staff Member Onboarding ---

export async function onboardStaffSetting(fd: FormData) {
  const email = fd.get('email')?.toString().trim();
  const fullName = fd.get('fullName')?.toString().trim();
  const role = fd.get('role')?.toString().trim();
  const rolesJson = fd.get('rolesJson')?.toString().trim();
  const department = fd.get('department')?.toString().trim();
  const shift = fd.get('shift')?.toString().trim();
  const rawPassword = fd.get('password')?.toString().trim();

  let roles: string[] | undefined;
  if (rolesJson) {
    try {
      const parsed = JSON.parse(rolesJson);
      if (Array.isArray(parsed) && parsed.length > 0) roles = parsed.map(String);
    } catch {
      // Fallback to single role field
    }
  }

  const effectiveRoles = roles ?? (role ? [role] : []);
  if (!email || !fullName || effectiveRoles.length === 0) {
    redirect('/settings?tab=staff&error=Email%2C+Full+Name%2C+and+at+least+one+Role+are+required.');
  }

  if (rawPassword && rawPassword.length < 8) {
    redirect('/settings?tab=staff&error=Optional+password+must+be+at+least+8+characters.');
  }

  let error: string | null = null;
  try {
    await api('/users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        fullName,
        role: effectiveRoles[0],
        roles: effectiveRoles,
        department: department || 'Front Office',
        shift: shift || 'General',
        ...(rawPassword ? { password: rawPassword } : {}),
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/staff');
  if (error) {
    redirect(`/settings?tab=staff&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=staff&ok=Onboarded+${encodeURIComponent(fullName)}+for+Google+1-Click+or+OTP+login`);
}

// --- Petty Cash Categories & Vendors Actions ---

export async function createExpenseCategorySetting(fd: FormData) {
  let error: string | null = null;
  const name = String(fd.get('name') ?? '').trim();
  const icon = String(fd.get('icon') ?? '📦').trim();
  const glAccountCode = String(fd.get('glAccountCode') ?? '5030').trim();
  const description = String(fd.get('description') ?? '').trim();
  try {
    await api('/hotel/expenses/categories', {
      method: 'POST',
      body: JSON.stringify({ name, icon, glAccountCode, description: description || undefined }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/expenses');
  if (error) {
    redirect(`/settings?tab=expenses&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=expenses&ok=Expense+category+created+successfully');
}

export async function updateVendorSetting(
  id: string,
  input: {
    name?: string;
    category?: string;
    contactPerson?: string;
    phone?: string;
    gstin?: string;
    paymentTerms?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/expenses/vendors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/expenses');
    return { ok: true, vendor: res.vendor };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function deleteRoomTypeAction(id: string, targetRoomTypeId?: string) {
  try {
    const res = await api<any>(`/hotel/room-types/${id}`, {
      method: 'DELETE',
      body: targetRoomTypeId ? JSON.stringify({ targetRoomTypeId }) : undefined,
    });
    revalidatePath('/settings');
    revalidatePath('/room-calendar');
    revalidatePath('/reservations');
    return { ok: true, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function transferRoomFloorAction(fromFloor: number, toFloor: number) {
  try {
    const res = await api<any>('/hotel/rooms/floors/transfer', {
      method: 'POST',
      body: JSON.stringify({ fromFloor, toFloor }),
    });
    revalidatePath('/settings');
    revalidatePath('/room-calendar');
    revalidatePath('/reservations');
    revalidatePath('/rooms');
    return { ok: true, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function deleteRoomAction(id: string, targetRoomId?: string) {
  try {
    const res = await api<any>(`/hotel/rooms/${id}`, {
      method: 'DELETE',
      body: targetRoomId ? JSON.stringify({ targetRoomId }) : undefined,
    });
    revalidatePath('/settings');
    revalidatePath('/rooms');
    revalidatePath('/dashboard');
    revalidatePath('/room-calendar');
    revalidatePath('/reservations');
    return { ok: true, message: res.message, archived: res.archived, transferredCount: res.transferredCount };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function deleteExpenseCategorySetting(id: string) {
  let error: string | null = null;
  try {
    await api(`/hotel/expenses/categories/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/expenses');
  if (error) {
    redirect(`/settings?tab=expenses&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=expenses&ok=Category+deleted+successfully');
}

export async function createVendorSetting(fd: FormData) {
  let error: string | null = null;
  const name = String(fd.get('name') ?? '').trim();
  const category = String(fd.get('category') ?? 'General Supplier').trim();
  const contactPerson = String(fd.get('contactPerson') ?? '').trim();
  const phone = String(fd.get('phone') ?? '').trim();
  const email = String(fd.get('email') ?? '').trim();
  const gstin = String(fd.get('gstin') ?? '').trim().toUpperCase();
  const panNumber = String(fd.get('panNumber') ?? '').trim().toUpperCase();
  const paymentTerms = String(fd.get('paymentTerms') ?? 'Cash on Delivery').trim();
  const address = String(fd.get('address') ?? '').trim();

  try {
    await api('/hotel/expenses/vendors', {
      method: 'POST',
      body: JSON.stringify({
        name,
        category,
        contactPerson: contactPerson || undefined,
        phone: phone || undefined,
        email: email || undefined,
        gstin: gstin || undefined,
        panNumber: panNumber || undefined,
        paymentTerms,
        address: address || undefined,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/expenses');
  if (error) {
    redirect(`/settings?tab=expenses&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=expenses&ok=Vendor+registered+successfully');
}

export async function deleteVendorSetting(id: string) {
  let error: string | null = null;
  try {
    await api(`/hotel/expenses/vendors/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/expenses');
  if (error) {
    redirect(`/settings?tab=expenses&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=expenses&ok=Vendor+deactivated+successfully');
}

export async function createCommonExpenseSetting(fd: FormData) {
  let error: string | null = null;
  const name = String(fd.get('name') ?? '').trim();
  const categoryCode = String(fd.get('categoryCode') ?? '').trim();
  const defaultAmount = Number(fd.get('defaultAmount') ?? 0);
  const defaultVendorName = String(fd.get('defaultVendorName') ?? '').trim();
  const defaultPaymentMode = String(fd.get('defaultPaymentMode') ?? 'CASH_DRAWER').trim();
  const description = String(fd.get('description') ?? '').trim();

  if (!name || !categoryCode) {
    redirect('/settings?tab=expenses&error=Expense+item+name+and+category+are+required.');
  }

  try {
    await api('/hotel/expenses/common-items', {
      method: 'POST',
      body: JSON.stringify({
        name,
        categoryCode,
        defaultAmount,
        defaultVendorName: defaultVendorName || undefined,
        defaultPaymentMode,
        description: description || undefined,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/expenses');
  if (error) {
    redirect(`/settings?tab=expenses&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=expenses&ok=Common+recurring+expense+item+saved+successfully');
}

export async function deleteCommonExpenseSetting(id: string) {
  let error: string | null = null;
  try {
    await api(`/hotel/expenses/common-items/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/expenses');
  if (error) {
    redirect(`/settings?tab=expenses&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=expenses&ok=Common+expense+item+removed');
}

export async function updateCommonExpenseAction(
  id: string,
  input: {
    name?: string;
    categoryCode?: string;
    defaultAmount?: number;
    defaultVendorName?: string;
    defaultPaymentMode?: string;
    description?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/expenses/common-items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/expenses');
    return { ok: true, item: res.item, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

// --- Banquet Venues Actions ---

export async function createVenueSetting(fd: FormData) {
  let error: string | null = null;
  const name = String(fd.get('name') ?? '').trim();
  const type = String(fd.get('type') ?? 'BANQUET_HALL').trim();
  const maxPax = Number(fd.get('maxPax') ?? 100);
  const baseRentalRate = Number(fd.get('baseRentalRate') ?? 0);
  const amenitiesStr = String(fd.get('amenities') ?? '').trim();
  const amenities = amenitiesStr ? amenitiesStr.split(',').map((s) => s.trim()) : [];

  try {
    await api('/hotel/banquets/venues', {
      method: 'POST',
      body: JSON.stringify({ name, type, maxPax, baseRentalRate, amenities }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/banquets');
  if (error) {
    redirect(`/settings?tab=banquets&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=banquets&ok=Banquet+venue+created+successfully');
}

export async function deleteVenueSetting(id: string) {
  let error: string | null = null;
  try {
    await api(`/hotel/banquets/venues/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/banquets');
  if (error) {
    redirect(`/settings?tab=banquets&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=banquets&ok=Venue+deactivated+successfully');
}

export async function deleteVenueTransferAction(id: string, targetVenueId?: string) {
  try {
    const res = await api<any>(`/hotel/banquets/venues/${id}`, {
      method: 'DELETE',
      body: targetVenueId ? JSON.stringify({ targetVenueId }) : undefined,
    });
    revalidatePath('/settings');
    revalidatePath('/banquets');
    return { ok: true, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

// --- Digital Concierge Actions ---

export async function updateConciergeSetting(fd: FormData) {
  let error: string | null = null;
  const wifiSsid = String(fd.get('wifiSsid') ?? '').trim();
  const wifiPassword = String(fd.get('wifiPassword') ?? '').trim();
  const receptionPhone = String(fd.get('receptionPhone') ?? '').trim();
  const receptionWhatsapp = String(fd.get('receptionWhatsapp') ?? '').trim();
  const breakfastTiming = String(fd.get('breakfastTiming') ?? '').trim();
  const poolTiming = String(fd.get('poolTiming') ?? '').trim();
  const gymTiming = String(fd.get('gymTiming') ?? '').trim();
  const googleReviewUrl = String(fd.get('googleReviewUrl') ?? '').trim();

  try {
    await api('/hotel/expenses/concierge-settings', {
      method: 'POST',
      body: JSON.stringify({
        wifiSsid,
        wifiPassword,
        receptionPhone,
        receptionWhatsapp,
        breakfastTiming: breakfastTiming || undefined,
        poolTiming: poolTiming || undefined,
        gymTiming: gymTiming || undefined,
        googleReviewUrl: googleReviewUrl || undefined,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/guest-portal');
  if (error) {
    redirect(`/settings?tab=concierge&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=concierge&ok=In-Room+Concierge+configuration+saved+successfully');
}

// --- Automated Night Audit Actions ---
export async function updateNightAuditScheduleSetting(fd: FormData) {
  let error: string | null = null;
  const autoAuditEnabled = fd.get('autoAuditEnabled') === 'true' || fd.get('autoAuditEnabled') === 'on';
  const autoAuditTime = String(fd.get('autoAuditTime') ?? '02:00').trim();

  try {
    await api('/hotel/night-audit/schedule-settings', {
      method: 'POST',
      body: JSON.stringify({ autoAuditEnabled, autoAuditTime }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/night-audit');
  if (error) {
    redirect(`/settings?tab=nightaudit&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=nightaudit&ok=Automated+Night+Audit+schedule+updated+successfully');
}

// --- Chart of Accounts (COA) Actions ---
export async function createChartOfAccountSetting(fd: FormData) {
  let error: string | null = null;
  const accountCode = String(fd.get('accountCode') ?? '').trim();
  const accountName = String(fd.get('accountName') ?? '').trim();
  const accountType = String(fd.get('accountType') ?? '').trim();
  const subCategory = String(fd.get('subCategory') ?? '').trim();

  try {
    await api('/hotel/accounting/chart-of-accounts', {
      method: 'POST',
      body: JSON.stringify({ accountCode, accountName, accountType, subCategory: subCategory || undefined }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/income');
  if (error) {
    redirect(`/settings?tab=accounting&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=accounting&ok=Account+created+successfully');
}

export async function deleteChartOfAccountSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  try {
    await api(`/hotel/accounting/chart-of-accounts/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/income');
  if (error) {
    redirect(`/settings?tab=accounting&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=accounting&ok=Account+deleted+successfully');
}

// --- Recipe Bill of Materials (BOM) Actions ---
export async function configureRecipeBOMSetting(fd: FormData) {
  let error: string | null = null;
  const menuItemId = String(fd.get('menuItemId') ?? '');
  const rawMaterialId = String(fd.get('rawMaterialId') ?? '');
  const quantityPerPortion = parseFloat(String(fd.get('quantityPerPortion') ?? '1'));

  try {
    await api('/hotel/restaurant/inventory/recipes', {
      method: 'POST',
      body: JSON.stringify({
        menuItemId,
        ingredients: [{ rawMaterialId, quantityPerPortion }],
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/restaurant');
  revalidatePath('/inventory');
  if (error) {
    redirect(`/settings?tab=recipes&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=recipes&ok=Recipe+ingredient+linked+successfully');
}

// --- Minibar Catalog Actions ---
export async function createMinibarItemSetting(fd: FormData) {
  let error: string | null = null;
  const itemName = String(fd.get('itemName') ?? '').trim();
  const category = String(fd.get('category') ?? 'BEVERAGE').trim();
  const unitPrice = parseFloat(String(fd.get('unitPrice') ?? '0'));
  const rawMaterialId = String(fd.get('rawMaterialId') ?? '').trim() || null;

  try {
    await api('/hotel/minibar/catalog', {
      method: 'POST',
      body: JSON.stringify({ itemName, category, unitPrice, rawMaterialId }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  revalidatePath('/housekeeping');
  if (error) {
    redirect(`/settings?tab=minibar&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=minibar&ok=Minibar+item+added+successfully');
}

export async function deleteMinibarItemSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  try {
    await api(`/hotel/minibar/catalog/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  if (error) {
    redirect(`/settings?tab=minibar&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=minibar&ok=Minibar+item+removed');
}

// --- Dynamic Pricing Rules Actions ---
export async function createDynamicPricingRuleSetting(fd: FormData) {
  let error: string | null = null;
  const ruleName = String(fd.get('ruleName') ?? '').trim();
  const ruleType = String(fd.get('ruleType') ?? 'OCCUPANCY_SURGE').trim();
  const conditionMinOccupancy = fd.get('conditionMinOccupancy') ? parseFloat(String(fd.get('conditionMinOccupancy'))) : undefined;
  const conditionMaxOccupancy = fd.get('conditionMaxOccupancy') ? parseFloat(String(fd.get('conditionMaxOccupancy'))) : undefined;
  const priceMultiplier = parseFloat(String(fd.get('priceMultiplier') ?? '1.0'));

  try {
    await api('/hotel/pricing-rules', {
      method: 'POST',
      body: JSON.stringify({ ruleName, ruleType, conditionMinOccupancy, conditionMaxOccupancy, priceMultiplier }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/room-calendar');
  revalidatePath('/rooms');
  if (error) {
    redirect(`/settings?tab=pricing&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=pricing&ok=Dynamic+pricing+rule+configured+successfully');
}

export async function updateDynamicPricingRuleSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const ruleName = String(fd.get('ruleName') ?? '').trim();
  const conditionMinOccupancy = fd.get('conditionMinOccupancy') ? parseFloat(String(fd.get('conditionMinOccupancy'))) : undefined;
  const conditionMaxOccupancy = fd.get('conditionMaxOccupancy') ? parseFloat(String(fd.get('conditionMaxOccupancy'))) : undefined;
  const priceMultiplier = parseFloat(String(fd.get('priceMultiplier') ?? '1.0'));
  const isActive = fd.get('isActive') === 'true' || fd.get('isActive') === 'on';

  try {
    await api(`/hotel/pricing-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ruleName, conditionMinOccupancy, conditionMaxOccupancy, priceMultiplier, isActive }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/room-calendar');
  revalidatePath('/rooms');
  if (error) {
    redirect(`/settings?tab=pricing&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=pricing&ok=Pricing+rule+updated+successfully');
}

export async function deleteDynamicPricingRuleSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  try {
    await api(`/hotel/pricing-rules/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  if (error) {
    redirect(`/settings?tab=pricing&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=pricing&ok=Pricing+rule+deleted');
}

// --- Housekeeping Turnaround Log Action ---
export async function logHousekeepingTurnaroundSetting(fd: FormData) {
  let error: string | null = null;
  const roomId = String(fd.get('roomId') ?? '');
  const toStatus = String(fd.get('toStatus') ?? '');
  const attendantName = String(fd.get('attendantName') ?? '').trim();
  const inspectionNotes = String(fd.get('inspectionNotes') ?? '').trim();
  const maintenanceIssue = String(fd.get('maintenanceIssue') ?? '').trim();

  try {
    await api('/hotel/housekeeping/turnaround', {
      method: 'POST',
      body: JSON.stringify({ roomId, toStatus, attendantName, inspectionNotes, maintenanceIssue }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  revalidatePath('/housekeeping');
  if (error) {
    redirect(`/settings?tab=housekeeping&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=housekeeping&ok=Room+turnaround+status+logged+successfully');
}

// --- Property Identity & Statutory Tax Profile ---
export async function updatePropertyProfileSetting(fd: FormData) {
  let error: string | null = null;
  const name = String(fd.get('name') ?? '').trim();
  const timezone = String(fd.get('timezone') ?? 'Asia/Kolkata').trim();
  const currency = String(fd.get('currency') ?? 'INR').trim().toUpperCase();
  const gstin = String(fd.get('gstin') ?? '').trim().toUpperCase();
  const fssaiLicenseNumber = String(fd.get('fssaiLicenseNumber') ?? '').trim();
  const defaultCheckInTime = String(fd.get('defaultCheckInTime') ?? '').trim();
  const defaultCheckOutTime = String(fd.get('defaultCheckOutTime') ?? '').trim();
  const tagline = String(fd.get('tagline') ?? '').trim();
  const contactPhone = String(fd.get('contactPhone') ?? '').trim();

  try {
    await api('/properties/current', {
      method: 'PATCH',
      body: JSON.stringify({
        name,
        timezone,
        currency,
        gstin: gstin || null,
        fssaiLicenseNumber: fssaiLicenseNumber || null,
        ...(defaultCheckInTime ? { defaultCheckInTime } : {}),
        ...(defaultCheckOutTime ? { defaultCheckOutTime } : {}),
        tagline: tagline || null,
        contactPhone: contactPhone || null,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/dashboard');
  revalidatePath('/reservations');
  revalidatePath('/billing');
  revalidatePath('/restaurant');
  revalidatePath('/guest-portal');
  if (error) {
    redirect(`/settings?tab=property&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=property&ok=Hotel+profile+and+check-in%2Fcheck-out+policy+updated+successfully');
}

// --- Individual Room Update ---
export async function updateRoomSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const roomTypeId = String(fd.get('roomTypeId') ?? '');
  const number = String(fd.get('number') ?? '').trim();
  const floor = Number(fd.get('floor') ?? 1);
  const baseRateStr = String(fd.get('baseRate') ?? '').trim();
  const hourlyRateStr = String(fd.get('hourlyRate') ?? '').trim();
  const lockType = String(fd.get('lockType') ?? 'both').trim();

  try {
    await api(`/hotel/rooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        roomTypeId,
        number,
        floor,
        baseRate: baseRateStr === '' ? null : Number(baseRateStr),
        hourlyRate: hourlyRateStr === '' ? null : Number(hourlyRateStr),
        lockType,
      }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  revalidatePath('/dashboard');
  revalidatePath('/room-calendar');
  if (error) {
    redirect(`/settings?tab=rooms&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=rooms&ok=${encodeURIComponent(`Room ${number} updated successfully`)}`);
}

// --- POS Terminals Update / Ping / Delete ---
export async function setDefaultPosTerminalSetting(id: string, name: string) {
  let error: string | null = null;
  try {
    await api(`/hotel/pos/terminals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isDefault: true }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/billing');
  if (error) {
    redirect(`/settings?tab=payments&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=payments&ok=${encodeURIComponent(`${name} set as primary terminal`)}`);
}

export async function pingPosTerminalSetting(id: string) {
  let error: string | null = null;
  let message = 'POS terminal online.';
  try {
    const res = await api<any>(`/hotel/pos/terminals/${id}/ping`, { method: 'POST' });
    message = res?.message || `Terminal online (${res?.latencyMs ?? 15}ms).`;
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  if (error) {
    redirect(`/settings?tab=payments&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=payments&ok=${encodeURIComponent(message)}`);
}

export async function deletePosTerminalSetting(id: string, name: string) {
  let error: string | null = null;
  try {
    await api(`/hotel/pos/terminals/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/billing');
  if (error) {
    redirect(`/settings?tab=payments&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=payments&ok=${encodeURIComponent(`Terminal ${name} deactivated`)}`);
}

export async function togglePosTerminalLiveModeSetting(id: string, name: string, nextLiveMode: boolean) {
  let error: string | null = null;
  try {
    await api(`/hotel/pos/terminals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ liveMode: nextLiveMode }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/billing');
  if (error) {
    redirect(`/settings?tab=payments&error=${encodeURIComponent(error)}`);
  }
  redirect(
    `/settings?tab=payments&ok=${encodeURIComponent(
      `${name} switched to ${nextLiveMode ? 'Live Gateway Mode' : 'Sandbox Mode'}`,
    )}`,
  );
}

// --- Staff Status Toggle & Remove ---
export async function toggleStaffStatusSetting(id: string, fullName: string) {
  let error: string | null = null;
  let statusText = 'updated';
  try {
    const res = await api<any>(`/users/${id}/status`, { method: 'PATCH' });
    statusText = res?.isActive ? 'activated' : 'suspended';
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/staff');
  if (error) {
    redirect(`/settings?tab=staff&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=staff&ok=${encodeURIComponent(`${fullName} access ${statusText}`)}`);
}

export async function deleteStaffSetting(id: string, fullName: string) {
  let error: string | null = null;
  try {
    await api(`/users/${id}`, { method: 'DELETE' });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/staff');
  if (error) {
    redirect(`/settings?tab=staff&error=${encodeURIComponent(error)}`);
  }
  redirect(`/settings?tab=staff&ok=${encodeURIComponent(`${fullName} removed from property staff`)}`);
}

export async function updatePosTerminalAction(
  id: string,
  input: {
    name?: string;
    provider?: string;
    connectionType?: string;
    terminalId?: string;
    merchantId?: string;
    ipAddress?: string;
    port?: number;
    apiKey?: string;
    webhookSecret?: string;
  },
) {
  try {
    const res = await api<any>(`/hotel/pos/terminals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/billing');
    return { ok: true, terminal: res };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function updateStaffProfileSettingAction(
  id: string,
  input: { fullName?: string; role?: string; roles?: string[]; department?: string; shift?: string },
) {
  try {
    const res = await api<any>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/staff');
    return { ok: true, staff: res.staff, message: res.message };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

// --- Statutory Compliance Settings ---
export async function updateComplianceSetting(fd: FormData) {
  let error: string | null = null;
  const boiHotelCode = String(fd.get('boiHotelCode') ?? '').trim();
  const policeJurisdiction = String(fd.get('policeJurisdiction') ?? '').trim();
  const rule114bCashLimit = Number(fd.get('rule114bCashLimit') ?? 50000);

  try {
    await api('/hotel/compliance/settings', {
      method: 'PATCH',
      body: JSON.stringify({ boiHotelCode, policeJurisdiction, rule114bCashLimit }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/compliance');
  if (error) {
    redirect(`/settings?tab=compliance&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=compliance&ok=Statutory+compliance+settings+saved+successfully');
}

// --- Marketing & Loyalty Settings ---
export async function updateMarketingSetting(fd: FormData) {
  let error: string | null = null;
  const loyaltySilverPct = fd.get('loyaltySilverPct');
  const loyaltyGoldPct = fd.get('loyaltyGoldPct');
  const loyaltyPlatinumPct = fd.get('loyaltyPlatinumPct');
  const loyaltyPointsPer100 = fd.get('loyaltyPointsPer100');
  const reviewDelay = fd.get('reviewDelay');
  const googleReviewUrl = fd.get('googleReviewUrl');

  const payload: Record<string, any> = {};
  if (loyaltySilverPct !== null) payload.loyaltySilverPct = Number(loyaltySilverPct);
  if (loyaltyGoldPct !== null) payload.loyaltyGoldPct = Number(loyaltyGoldPct);
  if (loyaltyPlatinumPct !== null) payload.loyaltyPlatinumPct = Number(loyaltyPlatinumPct);
  if (loyaltyPointsPer100 !== null) payload.loyaltyPointsPer100 = Number(loyaltyPointsPer100);
  if (reviewDelay !== null) payload.reviewDelay = String(reviewDelay);
  if (googleReviewUrl !== null) payload.googleReviewUrl = String(googleReviewUrl).trim();

  try {
    await api('/hotel/marketing/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/marketing');
  if (error) {
    redirect(`/settings?tab=marketing&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=marketing&ok=Marketing+and+loyalty+settings+saved+successfully');
}

// --- Banquet Venue Edit ---
export async function updateVenueSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const name = String(fd.get('name') ?? '').trim();
  const type = String(fd.get('type') ?? 'BANQUET_HALL').trim();
  const maxPax = Number(fd.get('maxPax') ?? 100);
  const baseRentalRate = Number(fd.get('baseRentalRate') ?? 0);
  const amenitiesStr = String(fd.get('amenities') ?? '').trim();
  const amenities = amenitiesStr ? amenitiesStr.split(',').map((s) => s.trim()).filter(Boolean) : [];

  try {
    await api(`/hotel/banquets/venues/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name, type, maxPax, baseRentalRate, amenities }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/banquets');
  if (error) {
    redirect(`/settings?tab=banquets&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=banquets&ok=Banquet+venue+updated+successfully');
}

// --- Minibar Item Edit ---
export async function updateMinibarItemSetting(fd: FormData) {
  let error: string | null = null;
  const id = String(fd.get('id') ?? '');
  const itemName = String(fd.get('itemName') ?? '').trim();
  const category = String(fd.get('category') ?? 'BEVERAGE').trim();
  const unitPrice = parseFloat(String(fd.get('unitPrice') ?? '0'));
  const rawMaterialId = fd.get('rawMaterialId') !== null ? (String(fd.get('rawMaterialId') ?? '').trim() || null) : undefined;

  try {
    await api(`/hotel/minibar/catalog/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ itemName, category, unitPrice, rawMaterialId }),
    });
  } catch (e) {
    error = errorMessage(e);
  }
  revalidatePath('/settings');
  revalidatePath('/rooms');
  revalidatePath('/housekeeping');
  if (error) {
    redirect(`/settings?tab=minibar&error=${encodeURIComponent(error)}`);
  }
  redirect('/settings?tab=minibar&ok=Minibar+item+updated+successfully');
}

// --- Ancillary Services Rate Card CRUD ---
export async function createAncillaryServiceAction(input: {
  name: string;
  categoryCode?: string;
  sacCode?: string;
  gstRate?: number;
  defaultPrice?: number;
  description?: string;
}) {
  try {
    const res = await api<any>('/hotel/config/ancillary-services', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/billing');
    return { ok: true, service: res.service, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function updateAncillaryServiceAction(
  id: string,
  input: {
    name?: string;
    categoryCode?: string;
    sacCode?: string;
    gstRate?: number;
    defaultPrice?: number;
    description?: string;
    isActive?: boolean;
  },
) {
  try {
    const res = await api<any>(`/hotel/config/ancillary-services/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/billing');
    return { ok: true, service: res.service, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function deleteAncillaryServiceAction(id: string) {
  try {
    const res = await api<any>(`/hotel/config/ancillary-services/${id}`, { method: 'DELETE' });
    revalidatePath('/settings');
    revalidatePath('/billing');
    return { ok: true, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

// --- Property Lookups CRUD (Departments, Shifts, Storage Locations, Units, Lockers, Guest Requests) ---
export async function createPropertyLookupAction(input: {
  kind: 'department' | 'shift' | 'storage_location' | 'inventory_unit' | 'lost_found_locker' | 'concierge_request';
  label: string;
  code?: string;
  icon?: string;
  description?: string;
}) {
  try {
    const res = await api<any>('/hotel/config/lookups', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/inventory');
    revalidatePath('/staff');
    revalidatePath('/housekeeping');
    revalidatePath('/guest-portal');
    return { ok: true, item: res.item, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function updatePropertyLookupAction(
  id: string,
  input: { label?: string; icon?: string; description?: string; isActive?: boolean },
) {
  try {
    const res = await api<any>(`/hotel/config/lookups/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    revalidatePath('/settings');
    revalidatePath('/inventory');
    revalidatePath('/staff');
    revalidatePath('/housekeeping');
    revalidatePath('/guest-portal');
    return { ok: true, item: res.item, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function deletePropertyLookupAction(id: string, targetLabel?: string) {
  try {
    const res = await api<any>(`/hotel/config/lookups/${id}`, {
      method: 'DELETE',
      body: targetLabel ? JSON.stringify({ targetLabel }) : undefined,
    });
    revalidatePath('/settings');
    revalidatePath('/inventory');
    revalidatePath('/staff');
    revalidatePath('/housekeeping');
    revalidatePath('/guest-portal');
    return { ok: true, message: res.message };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

