import { z } from 'zod';
import { PLAN_KEYS, ROLES, normalizeRolesList } from './features';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

const optionalTenant = z
  .string()
  .trim()
  .max(41)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : undefined))
  .refine((v) => v === undefined || v.length >= 2, 'Tenant identifier must be at least 2 characters');

export const loginSchema = z.object({
  tenant: optionalTenant,
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
});

export const sendEmailOtpSchema = z.object({
  tenant: optionalTenant,
  email: z.string().trim().email().max(200),
});
export type SendEmailOtpInput = z.infer<typeof sendEmailOtpSchema>;

export const verifyEmailOtpSchema = z.object({
  tenant: optionalTenant,
  email: z.string().trim().email().max(200),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});
export type VerifyEmailOtpInput = z.infer<typeof verifyEmailOtpSchema>;

export const googleLoginSchema = z.object({
  idToken: z.string().min(20).max(8000),
  tenant: optionalTenant,
});
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;

export const googleAccessRequestSchema = z
  .object({
    idToken: z.string().min(20).max(8000),
    tenant: optionalTenant,
    tenantId: z.string().uuid().optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((val) => Boolean(val.tenant || val.tenantId), {
    message: 'Please select a hotel to request access.',
  });
export type GoogleAccessRequestInput = z.infer<typeof googleAccessRequestSchema>;

export const selectWorkspaceSchema = z.object({
  selectionToken: z.string().min(20).max(4000),
  tenantId: z.string().uuid(),
  propertyId: z.string().uuid(),
});
export type SelectWorkspaceInput = z.infer<typeof selectWorkspaceSchema>;

export const switchWorkspaceSchema = z.object({
  tenantId: z.string().uuid(),
  propertyId: z.string().uuid(),
});
export type SwitchWorkspaceInput = z.infer<typeof switchWorkspaceSchema>;

export const approveStaffRequestSchema = z
  .object({
    role: z.enum(ROLES).optional(),
    roles: z.array(z.enum(ROLES)).min(1).max(11).optional(),
    department: z.string().trim().min(2).max(80).default('Front Office'),
    shift: z.string().trim().min(2).max(80).default('General'),
  })
  .refine((v) => Boolean(v.role || (v.roles && v.roles.length > 0)), {
    message: 'Select at least one operational role',
  })
  .transform((v) => {
    const normalized = normalizeRolesList(v.role ?? v.roles?.[0], v.roles);
    return {
      role: normalized[0],
      roles: normalized,
      department: v.department,
      shift: v.shift,
    };
  });
export type ApproveStaffRequestInput = z.infer<typeof approveStaffRequestSchema>;

// --- Platform HQ Seller Attribution, Payment Proof, & Commission Schemas ---

export const platformSellerAccountModes = ['dedicated', 'shared_roster', 'shared_login'] as const;
export type PlatformSellerAccountMode = (typeof platformSellerAccountModes)[number];

export const createPlatformSellerSchema = z.object({
  fullName: z.string().trim().min(2, 'Seller name is required').max(120),
  email: z.string().trim().toLowerCase().email().max(200).optional().or(z.literal('')).transform((v) => (v && v.trim() ? v.trim() : undefined)),
  phone: z.string().trim().max(30).optional(),
  accountMode: z.enum(platformSellerAccountModes).default('shared_roster'),
  canAutoMarkPaid: z.boolean().default(false),
  commissionType: z.enum(['percent', 'flat']).default('percent'),
  commissionValue: z.number().min(0).max(100000).default(10),
  renewalCommissionPercent: z.number().min(0).max(100).default(0),
  password: z
    .string()
    .max(100)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v && v.trim() ? v.trim() : undefined))
    .refine((v) => v === undefined || v.length >= 8, 'Password must be at least 8 characters if set'),
});
export type CreatePlatformSellerInput = z.infer<typeof createPlatformSellerSchema>;

export const updatePlatformSellerSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  canAutoMarkPaid: z.boolean().optional(),
  commissionType: z.enum(['percent', 'flat']).optional(),
  commissionValue: z.number().min(0).max(100000).optional(),
  renewalCommissionPercent: z.number().min(0).max(100).optional(),
  isActive: z.boolean().optional(),
});
export type UpdatePlatformSellerInput = z.infer<typeof updatePlatformSellerSchema>;

export const submitSubscriptionProofSchema = z.object({
  invoiceId: z.string().uuid().optional(),
  planKey: z.enum(['starter', 'growth', 'enterprise']).optional(),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  paymentMethod: z.enum(['offline_upi', 'offline_bank_transfer', 'offline_cash', 'offline_cheque']).default('offline_upi'),
  amountPaid: z.number().positive('Paid amount must be greater than zero'),
  referenceNumber: z.string().trim().min(3, 'UTR / transaction reference is required').max(100),
  payerNotes: z.string().trim().max(300).optional(),
  proofImageData: z
    .string()
    .max(2_800_000, 'Proof image exceeds 2 MB limit')
    .refine((val) => !val || val.startsWith('data:image/'), 'Proof must be a PNG/JPEG/WebP image')
    .optional(),
});
export type SubmitSubscriptionProofInput = z.infer<typeof submitSubscriptionProofSchema>;

export const verifySubscriptionInvoiceSchema = z.object({
  amountVerified: z.number().min(0).optional(),
  paymentMethod: z.enum(['offline_cash', 'offline_upi', 'offline_bank_transfer', 'offline_cheque', 'razorpay_mandate']).optional(),
  referenceNumber: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(300).optional(),
  months: z.number().int().min(1).max(24).optional(),
});

export const rejectSubscriptionInvoiceSchema = z.object({
  reason: z.string().trim().min(3, 'Please specify why the proof was rejected').max(300),
});

export const markCommissionPaidSchema = z.object({
  payoutReference: z.string().trim().min(2, 'Payout reference / UTR is required').max(100),
  payoutNotes: z.string().trim().max(300).optional(),
});

export const importBankStatementSchema = z.object({
  csvText: z.string().trim().min(5, 'Paste or upload bank statement rows').max(500_000),
  batchLabel: z.string().trim().max(80).optional(),
});

export const claimBankEntrySchema = z.object({
  tenantId: z.string().uuid(),
  planKey: z.enum(['starter', 'growth', 'enterprise']).optional(),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  sellerId: z.string().uuid().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
});

export const createUserSchema = z.object({
  email: z.string().email().max(200),
  fullName: z.string().min(1).max(120),
  role: z.enum(ROLES).refine((r) => r !== 'owner', 'Only the account owner can be an owner'),
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});

export const updateOwnProfileSchema = z.object({
  fullName: z.string().trim().min(1, 'Name is required').max(120),
  phone: z.string().trim().max(30).transform((value) => value || null)
    .refine((value) => value === null || (/^\+?[0-9 ().-]+$/.test(value) && value.replace(/\D/g, '').length >= 7 && value.replace(/\D/g, '').length <= 15), 'Enter a valid phone number with 7 to 15 digits.'),
});

export const requestEmailChangeSchema = z.object({
  newEmail: z.string().trim().email('Enter a valid email address').max(200).transform((value) => value.toLowerCase()),
  currentPassword: z.string().min(1, 'Enter your current password').max(200),
});

export const verifyEmailChangeSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/, 'This verification link is invalid or expired.'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(200),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200),
  confirmPassword: z.string().min(10).max(200),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'], message: 'The new passwords do not match.',
});

export const requestPasswordResetSchema = z.object({
  tenant: optionalTenant,
  email: z.string().trim().email('Enter a valid email address').max(200).transform((value) => value.toLowerCase()),
});

export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/, 'This reset link is invalid or expired.'),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200),
  confirmPassword: z.string().min(10).max(200),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'], message: 'The new passwords do not match.',
});

export const activateAccountSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/, 'This activation link is invalid or expired.'),
  newPassword: z.string().min(10, 'Use at least 10 characters').max(200),
  confirmPassword: z.string().min(10).max(200),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'], message: 'The passwords do not match.',
});

export const resendActivationSchema = z.object({
  tenant: z.string().trim().min(2).max(41).optional(),
  email: z.string().trim().email('Enter a valid email address').max(200).transform((value) => value.toLowerCase()),
});

export const switchPlanSchema = z.object({
  planKey: z.enum(PLAN_KEYS),
});

export type SwitchPlanInput = z.infer<typeof switchPlanSchema>;

export const createRoomTypeSchema = z.object({
  name: z.string().min(1).max(80),
  baseRate: z.coerce.number().min(0).max(10_000_000),
  hourlyRate: z.coerce.number().min(0).max(10_000_000).optional(),
  capacity: z.coerce.number().int().min(1).max(20).default(2),
  description: z.string().max(500).optional(),
});

export const createRoomSchema = z.object({
  roomTypeId: z.string().uuid(),
  number: z.string().min(1).max(20),
  floor: z.coerce.number().int().min(-5).max(200).default(0),
  baseRate: z.coerce.number().min(0).max(10_000_000).optional(),
  hourlyRate: z.coerce.number().min(0).max(10_000_000).optional(),
  lockType: z.enum(['brass_key', 'rfid_card', 'both']).default('both'),
});

const nullableRateValue = z.union([
  z.null(),
  z.coerce.number().min(0).max(10_000_000),
]);

export const updateRoomTypeSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  baseRate: z.coerce.number().min(0).max(10_000_000).optional(),
  hourlyRate: nullableRateValue.optional(),
  capacity: z.coerce.number().int().min(1).max(20).optional(),
  description: z.string().max(500).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'Change at least one room type field');

export const updateRoomSchema = z.object({
  roomTypeId: z.string().uuid().optional(),
  number: z.string().min(1).max(20).optional(),
  floor: z.coerce.number().int().min(-5).max(200).optional(),
  baseRate: nullableRateValue.optional(),
  hourlyRate: nullableRateValue.optional(),
  lockType: z.enum(['brass_key', 'rfid_card', 'both']).optional(),
}).refine((value) => Object.keys(value).length > 0, 'Change at least one room field');

export const ROOM_STATUSES = ['available', 'occupied', 'cleaning', 'maintenance'] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];
export const updateRoomStatusSchema = z.object({ status: z.enum(ROOM_STATUSES) });

const guestProfileSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(120),
  phone: z.string().trim().min(7, 'Phone number is required and must contain at least 7 digits').max(30)
    .regex(/^\+?[0-9 ().-]+$/, 'Enter a valid phone number')
    .refine((phone) => phone.replace(/\D/g, '').length >= 7 && phone.replace(/\D/g, '').length <= 15, 'Phone number must contain 7 to 15 digits'),
  email: z.string().trim().email('Enter a valid email address').max(200).optional().or(z.literal('').transform(() => undefined)),
  nationality: z.string().trim().max(60).optional().or(z.literal('').transform(() => undefined)),
  idType: z.string().trim().min(1, 'ID document type is required').max(40),
  idNumber: z.string().trim().min(1, 'Identity number is required').max(60),
  dateOfBirth: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date of birth (YYYY-MM-DD)').optional().nullable().or(z.literal('').transform(() => undefined)),
  vip: z.boolean().default(false),
  notes: z.string().max(1000).optional(),
  customFields: z.record(z.unknown()).default({}),
});

const validateGuestIdentity = (guest: { idType?: string; idNumber?: string }, ctx: z.RefinementCtx) => {
  if (guest.idType?.toLocaleLowerCase() === 'aadhaar' && guest.idNumber && !/^\d{4}$/.test(guest.idNumber.trim())) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['idNumber'], message: 'For Aadhaar, store only the last four digits.' });
  }
};

export const createGuestSchema = guestProfileSchema.superRefine(validateGuestIdentity);
export const updateGuestSchema = guestProfileSchema.partial().superRefine(validateGuestIdentity);

export const guestIdentityAttachmentSchema = z.object({
  fileName: z.string().min(1).max(180),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  base64: z.string().min(1),
  documentType: z.enum(['aadhaar_masked', 'passport', 'driving_license', 'voter_id', 'other']),
  consentGiven: z.literal(true),
  consentMethod: z.enum(['written', 'verbal', 'digital']),
  aadhaarMasked: z.boolean().default(false),
}).superRefine((attachment, ctx) => {
  if (attachment.documentType === 'aadhaar_masked' && !attachment.aadhaarMasked) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['aadhaarMasked'], message: 'Confirm the Aadhaar copy has the first eight digits masked.' });
  }
});

const reservationGuestSchema = guestProfileSchema.extend({
  idType: z.enum(['aadhaar', 'passport', 'driving_license', 'voter_id', 'other']),
  idNumber: z.string().trim().min(1, 'Identity number is required').max(60),
  identityDocument: guestIdentityAttachmentSchema,
}).superRefine((guest, ctx) => {
  validateGuestIdentity(guest, ctx);
  const expectedType = guest.idType === 'aadhaar' ? 'aadhaar_masked' : guest.idType;
  if (guest.identityDocument.documentType !== expectedType) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['identityDocument', 'documentType'], message: 'Uploaded document category must match the identity type.' });
  }
});

export const createReservationSchema = z
  .object({
    guestId: z.string().uuid().optional(),
    newGuest: reservationGuestSchema.optional(),
    guestIds: z.array(z.string().uuid()).max(19).optional().default([]),
    newCompanions: z.array(reservationGuestSchema).max(19).optional().default([]),
    existingGuestDocuments: z.array(z.object({ guestId: z.string().uuid(), attachment: guestIdentityAttachmentSchema })).max(20).optional().default([]),
    roomId: z.string().uuid(),
    checkIn: isoDate,
    checkOut: isoDate,
    checkInTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    checkOutTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    rateMode: z.enum(['nightly','hourly']).default('nightly'),
    priceOverride: z.coerce.number().min(0).max(100_000_000).optional(),
    hourlyRateOverride: z.coerce.number().min(0).max(10_000_000).optional(),
    unitRateOverride: z.coerce.number().min(0).max(10_000_000).optional(),
    overrideReason: z.string().max(300).optional(),
    adults: z.coerce.number().int().min(1).max(20).optional().default(1),
    children: z.coerce.number().int().min(0).max(20).optional().default(0),
    specialRequests: z.string().max(1000).optional(),
  })
  .refine((v) => v.guestIds.length + v.newCompanions.length <= 19, { path: ['newCompanions'], message: 'A reservation can include up to 20 guests including the primary guest.' })
  .refine((v) => new Set(v.existingGuestDocuments.map((item) => item.guestId)).size === v.existingGuestDocuments.length, { path: ['existingGuestDocuments'], message: 'Only one identity upload per selected guest is allowed.' })
  .refine((v) => (!!v.guestId !== !!v.newGuest), { path: ['guestId'], message: 'Select an existing guest or enter a new guest profile.' })
  .refine((v) => v.checkOut > v.checkIn || (v.checkOut === v.checkIn && v.rateMode === 'hourly' && !!v.checkInTime && !!v.checkOutTime && v.checkOutTime > v.checkInTime), { path: ['checkOut'], message: 'Check-out must be after check-in' })
  .refine((v) => v.rateMode !== 'hourly' || (!!v.checkInTime && !!v.checkOutTime), { path: ['checkInTime'], message: 'Hourly bookings require check-in and check-out times' })
  .refine((v) => (v.priceOverride === undefined && v.hourlyRateOverride === undefined && v.unitRateOverride === undefined) || !!v.overrideReason?.trim(), { path: ['overrideReason'], message: 'A reason is required for a manual rate or total price override' })
  .refine((v) => [v.priceOverride, v.hourlyRateOverride, v.unitRateOverride].filter((value) => value !== undefined).length <= 1, { path: ['unitRateOverride'], message: 'Use only one manual price override.' })
  .refine((v) => v.hourlyRateOverride === undefined || v.rateMode === 'hourly', { path: ['hourlyRateOverride'], message: 'An hourly rate override can only be used for hourly reservations.' });

export const updateReservationSchema = z
  .object({
    checkIn: isoDate.optional(),
    checkOut: isoDate.optional(),
    checkInTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
    checkOutTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
    rateMode: z.enum(['nightly', 'hourly']).optional(),
    unitRateOverride: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
    overrideReason: z.string().max(300).nullable().optional(),
    bookingSource: z
      .enum(['direct', 'walk_in', 'makemytrip', 'booking_com', 'agoda', 'expedia', 'airbnb', 'corporate'])
      .optional(),
    adults: z.coerce.number().int().min(1).max(20).optional(),
    children: z.coerce.number().int().min(0).max(20).optional(),
    specialRequests: z.string().max(1000).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Provide at least one stay field to update.',
  })
  .refine(
    (v) => v.unitRateOverride === undefined || v.unitRateOverride === null || !!v.overrideReason?.trim(),
    { path: ['overrideReason'], message: 'A reason is required when setting a manual rate override.' },
  );

export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;

export const addReservationCompanionSchema = z
  .object({
    guestId: z.string().uuid().optional(),
    newGuest: createGuestSchema.optional(),
  })
  .refine((v) => !!v.guestId !== !!v.newGuest, {
    message: 'Select an existing guest or enter new companion details.',
  });

export type AddReservationCompanionInput = z.infer<typeof addReservationCompanionSchema>;

export const RESERVATION_STATUSES = ['reserved', 'checked_in', 'checked_out', 'cancelled'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const customFieldDefinitionSchema = z.object({
  entity: z.enum(['guest']),
  key: z.string().regex(/^[a-z][a-z0-9_]{0,40}$/, 'Lowercase letters, digits and underscores'),
  label: z.string().min(1).max(80),
  fieldType: z.enum(['text', 'number', 'date', 'boolean', 'select']),
  required: z.boolean().default(false),
  options: z.array(z.string().min(1).max(80)).max(50).optional(),
  sortOrder: z.coerce.number().int().default(0),
});

export const postFolioChargeSchema = z.object({
  category: z.enum(['ACCOMMODATION', 'FNB_REST', 'FNB_ROOM_SERVICE', 'LAUNDRY', 'SPA', 'OTHER']).default('ACCOMMODATION'),
  description: z.string().trim().min(1, 'Description is required').max(120),
  quantity: z.coerce.number().finite('Quantity must be a valid number').min(0.01).max(1000).default(1),
  unitPrice: z.coerce.number().finite('Unit price must be a valid number').min(0).max(10_000_000),
  isInterstate: z.boolean().default(false),
});

export const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const PAYMENT_METHODS = [
  'cash',
  'card',
  'upi',
  'qr_box',
  'bank_transfer',
  'corporate_ledger',
  'pos_machine',
  'other',
] as const;

export const collectFolioPaymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  amount: z.coerce.number().finite('Amount must be a valid number').min(0.01).max(100_000_000),
  reference: z.string().trim().max(100).optional(),
  payerGuestId: z.string().uuid().optional(),
  payerName: z.string().trim().max(120).optional(),
  payerPhone: z.string().trim().max(30).optional(),
  corporateAccountId: z.string().uuid().optional(),
  panNumber: z.string().trim().toUpperCase().optional().transform((v) => v || undefined),
  notes: z.string().trim().max(300).optional(),
  gatewayProvider: z.string().trim().max(40).optional(),
  paymentIntentId: z.string().uuid().optional(),
  // POS Hardware Machine Fields
  posTerminalId: z.string().uuid().optional(),
  cardBrand: z.string().trim().max(40).optional(),
  cardLastFour: z.string().trim().max(4).optional(),
  bankRrn: z.string().trim().max(30).optional(),
  authCode: z.string().trim().max(30).optional(),
  posSlipData: z.record(z.any()).optional(),
}).superRefine((data, ctx) => {
  if (data.method === 'cash') {
    if (data.amount >= 200_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'Under Section 269ST, cash payments of ₹2,00,000 or more are prohibited. Settle via Card/UPI/Bank Transfer.',
      });
    }
    if (data.amount > 50_000 && (!data.panNumber || !panRegex.test(data.panNumber))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['panNumber'],
        message: 'Under Rule 114B of the Income Tax Act, cash payments exceeding ₹50,000 require a valid PAN card number.',
      });
    }
  }
  if (data.method === 'corporate_ledger' && !data.corporateAccountId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['corporateAccountId'],
      message: 'Select a corporate company account for direct ledger billing.',
    });
  }
});

export const collectSplitPaymentSchema = z.object({
  tenders: z.array(collectFolioPaymentSchema).min(1, 'Add at least one payment tender').max(20),
});
export type CollectSplitPaymentInput = z.infer<typeof collectSplitPaymentSchema>;

export const refundFolioPaymentSchema = z.object({
  method: z.enum(['cash', 'upi', 'bank_transfer', 'card']),
  amount: z.coerce.number().finite('Refund amount must be a valid number').min(0.01).max(10_000_000),
  reason: z.string().trim().min(3, 'Refund reason is required').max(200),
  reference: z.string().trim().max(100).optional(),
  payerName: z.string().trim().max(120).optional(),
});
export type RefundFolioPaymentInput = z.infer<typeof refundFolioPaymentSchema>;

export const createBillingGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group / Event name is required').max(120),
  groupType: z.enum(['wedding', 'event', 'corporate', 'family', 'group']).default('wedding'),
  hostName: z.string().trim().min(2, 'Primary host / payer name is required').max(120),
  hostPhone: z.string().trim().max(30).optional(),
  hostEmail: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)),
  hostGstin: z.string().trim().max(15).optional(),
  companyName: z.string().trim().max(120).optional(),
  billingScope: z.enum(['all', 'room_only']).default('all'),
  notes: z.string().trim().max(500).optional(),
  reservationIds: z.array(z.string().uuid()).max(100).optional().default([]),
});
export type CreateBillingGroupInput = z.infer<typeof createBillingGroupSchema>;

export const linkGroupReservationsSchema = z.object({
  reservationIds: z.array(z.string().uuid()).min(1, 'Select at least one reservation').max(100),
});
export type LinkGroupReservationsInput = z.infer<typeof linkGroupReservationsSchema>;

export const collectGroupPaymentSchema = z.object({
  tenders: z.array(collectFolioPaymentSchema).min(1, 'Add at least one payment').max(20),
  reservationIds: z.array(z.string().uuid()).optional(),
  allocationStrategy: z.enum(['sequential', 'proportional']).default('sequential'),
});
export type CollectGroupPaymentInput = z.infer<typeof collectGroupPaymentSchema>;

export const issueTaxInvoiceSchema = z.object({
  invoiceType: z.enum(['B2C', 'B2B', 'CREDIT_NOTE', 'DEBIT_NOTE']).default('B2C'),
  guestGstin: z.string().trim().toUpperCase().optional().transform((v) => v || undefined),
  guestCompanyName: z.string().trim().max(120).optional().transform((v) => v || undefined),
  placeOfSupplyStateCode: z.string().regex(/^[0-9]{2}$/, 'Enter a 2-digit Indian State code (e.g. 27 for Maharashtra)').default('27'),
  isInterstate: z.boolean().default(false),
}).superRefine((data, ctx) => {
  if (data.invoiceType === 'B2B') {
    if (!data.guestGstin || !gstinRegex.test(data.guestGstin)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['guestGstin'],
        message: 'A valid 15-character GSTIN is required for B2B tax invoices.',
      });
    }
    if (!data.guestCompanyName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['guestCompanyName'],
        message: 'Company name is required for B2B invoices.',
      });
    }
  }
});

export const createFormCSchema = z.object({
  reservationId: z.string().uuid(),
  guestId: z.string().uuid(),
  passportNumber: z.string().trim().min(3).max(30),
  passportCountry: z.string().trim().min(2).max(60),
  passportIssueDate: isoDate,
  passportExpiryDate: isoDate,
  visaNumber: z.string().trim().min(3).max(30),
  visaType: z.string().trim().min(1).max(30),
  visaValidUntil: isoDate,
  visaIssuePlace: z.string().trim().min(2).max(60),
  arrivalDateInIndia: isoDate,
  arrivedFromCityCountry: z.string().trim().min(2).max(100),
  nextDestinationCityCountry: z.string().trim().min(2).max(100),
  purposeOfVisit: z.enum(['tourism', 'business', 'medical', 'conference', 'employment', 'other']).default('tourism'),
  employedInIndia: z.boolean().default(false),
});

export const createCorporateAccountSchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is required').max(120),
  gstin: z.string().trim().toUpperCase().optional().transform((v) => v || undefined),
  panNumber: z.string().trim().toUpperCase().optional().transform((v) => v || undefined),
  contactPerson: z.string().trim().max(100).optional(),
  contactEmail: z.string().trim().email().max(200).optional().or(z.literal('').transform(() => undefined)),
  contactPhone: z.string().trim().max(30).optional(),
  creditLimit: z.coerce.number().finite('Credit limit must be a valid number').min(0).max(100_000_000).default(0),
  creditPeriodDays: z.coerce.number().int().min(0).max(180).default(30),
  billingAddress: z.record(z.unknown()).default({}),
}).superRefine((data, ctx) => {
  if (data.gstin && !gstinRegex.test(data.gstin)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['gstin'], message: 'Enter a valid 15-character GSTIN' });
  }
  if (data.panNumber && !panRegex.test(data.panNumber)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['panNumber'], message: 'Enter a valid 10-character PAN' });
  }
});

export type PostFolioChargeInput = z.infer<typeof postFolioChargeSchema>;
export type CollectFolioPaymentInput = z.infer<typeof collectFolioPaymentSchema>;
export type IssueTaxInvoiceInput = z.infer<typeof issueTaxInvoiceSchema>;
export type CreateFormCInput = z.infer<typeof createFormCSchema>;
export type CreateCorporateAccountInput = z.infer<typeof createCorporateAccountSchema>;

export type CreateRoomTypeInput = z.infer<typeof createRoomTypeSchema>;
export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomTypeInput = z.infer<typeof updateRoomTypeSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type CreateGuestInput = z.infer<typeof createGuestSchema>;
export type GuestIdentityAttachment = z.infer<typeof guestIdentityAttachmentSchema>;
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;
export type RequestEmailChangeInput = z.infer<typeof requestEmailChangeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ActivateAccountInput = z.infer<typeof activateAccountSchema>;
export type ResendActivationInput = z.infer<typeof resendActivationSchema>;
export type CustomFieldDefinitionInput = z.infer<typeof customFieldDefinitionSchema>;

// --- OTA Channel Manager Schemas ---

export const otaChannelKeys = ['makemytrip', 'booking_com', 'agoda', 'expedia', 'airbnb'] as const;
export type OtaChannelKey = (typeof otaChannelKeys)[number];

export const saveOtaConnectionSchema = z.object({
  channelKey: z.enum(otaChannelKeys),
  channelName: z.string().trim().min(2).max(100),
  hotelCode: z.string().trim().min(1, 'Property/Hotel ID on channel is required').max(100),
  apiKey: z.string().trim().optional(),
  apiSecret: z.string().trim().optional(),
  isActive: z.boolean().default(true),
  syncMode: z.enum(['two_way', 'inbound_only', 'outbound_only']).default('two_way'),
  commissionRate: z.coerce.number().finite().min(0).max(100).default(15),
});

export const simulateOtaBookingSchema = z.object({
  channelKey: z.enum(otaChannelKeys),
  guestName: z.string().trim().min(2, 'Guest name is required'),
  guestPhone: z.string().trim().optional(),
  guestEmail: z.string().trim().email().optional().or(z.literal('')),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid YYYY-MM-DD required'),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid YYYY-MM-DD required'),
  roomTypeId: z.string().uuid().optional(),
  totalAmount: z.coerce.number().finite().min(1, 'Amount must be greater than zero'),
  commissionRate: z.coerce.number().finite().min(0).max(100).default(15),
});

export type SaveOtaConnectionInput = z.infer<typeof saveOtaConnectionSchema>;
export type SimulateOtaBookingInput = z.infer<typeof simulateOtaBookingSchema>;

// --- Enterprise Delegation & Staff Provisioning Schemas ---

export const createStaffSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(200),
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    role: z.enum(ROLES).optional(),
    roles: z.array(z.enum(ROLES)).min(1).max(11).optional(),
    department: z.string().trim().min(2).max(80).default('Front Office'),
    shift: z.string().trim().min(2).max(80).default('General'),
    password: z
      .string()
      .max(200)
      .optional()
      .or(z.literal(''))
      .transform((v) => (v && v.trim() ? v.trim() : undefined))
      .refine((v) => v === undefined || v.length >= 8, 'Use at least 8 characters if setting a manual password'),
  })
  .refine((v) => Boolean(v.role || (v.roles && v.roles.length > 0)), {
    message: 'Select at least one role for this team member',
  })
  .transform((v) => {
    const normalized = normalizeRolesList(v.role ?? v.roles?.[0], v.roles);
    return {
      ...v,
      role: normalized[0],
      roles: normalized,
    };
  });

export type CreateStaffInput = z.infer<typeof createStaffSchema>;

// --- Guest Loyalty & Marketing Schemas ---

export const loyaltyTiers = ['bronze', 'silver', 'gold', 'platinum', 'kohinoor'] as const;
export type LoyaltyTier = (typeof loyaltyTiers)[number];

export const sendReviewRequestSchema = z.object({
  guestId: z.string().uuid(),
  reservationId: z.string().uuid().optional(),
  channel: z.enum(['whatsapp', 'email', 'sms']).default('whatsapp'),
  recipientPhone: z.string().trim().optional(),
  recipientEmail: z.string().trim().email().optional().or(z.literal('')),
  customMessage: z.string().trim().max(1000).optional(),
  platform: z.enum(['google', 'tripadvisor', 'direct_nps']).default('google'),
});

export const createMarketingCampaignSchema = z.object({
  title: z.string().trim().min(3, 'Campaign title must be at least 3 characters').max(120),
  campaignType: z.enum(['repeat_booking', 'inactive_reengagement', 'festive_offer', 'vip_loyalty', 'corporate_renewal']),
  channel: z.enum(['whatsapp', 'email']).default('whatsapp'),
  audienceSegment: z.enum(['all_guests', 'recent_checkouts', 'inactive_90_days', 'vip_platinum', 'corporate']),
  templateMessage: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
  discountCode: z.string().trim().max(30).optional(),
});

export const updateGuestLoyaltySchema = z.object({
  tier: z.enum(loyaltyTiers).optional(),
  preferences: z.record(z.any()).optional(),
  anniversaryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  birthdayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  pointsAdjustment: z.number().int().optional(),
});

export type SendReviewRequestInput = z.infer<typeof sendReviewRequestSchema>;
export type CreateMarketingCampaignInput = z.infer<typeof createMarketingCampaignSchema>;
export type UpdateGuestLoyaltyInput = z.infer<typeof updateGuestLoyaltySchema>;

export const updateUpiSettingsSchema = z.object({
  upiId: z
    .string()
    .trim()
    .min(3, 'UPI ID must be at least 3 characters')
    .max(120, 'UPI ID cannot exceed 120 characters')
    .regex(
      /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z0-9.\-_]{2,64}$/,
      'Enter a valid UPI ID (e.g. hotel@hdfcbank or 9876543210@paytm)',
    ),
  upiMerchantName: z.string().trim().min(2, 'Merchant name must be at least 2 characters').max(120).optional(),
});
export type UpdateUpiSettingsInput = z.infer<typeof updateUpiSettingsSchema>;

// --- Hardware POS Terminal (EDC Machine) Integration Schemas ---

export const posProviderEnum = z.enum([
  'pine_labs',
  'paytm_edc',
  'razorpay_pos',
  'phonepe_qr',
  'bharatpe_qr',
  'cashfree_qr',
  'mswipe',
  'innoviti',
  'ingenico_lan',
  'stripe_terminal',
  'static_qr_box',
  'generic_serial',
  'generic_ip',
]);
export type PosProvider = z.infer<typeof posProviderEnum>;

export const posConnectionTypeEnum = z.enum([
  'cloud_lan',
  'local_ip',
  'web_serial',
  'aggregator_qr',
  'webhook_only',
  'standalone',
]);
export type PosConnectionType = z.infer<typeof posConnectionTypeEnum>;

export const createPosTerminalSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  terminalId: z.string().trim().min(3, 'Terminal ID (TID) must be at least 3 characters').max(50),
  merchantId: z.string().trim().max(50).optional(),
  provider: posProviderEnum.default('pine_labs'),
  connectionType: posConnectionTypeEnum.default('cloud_lan'),
  ipAddress: z.string().trim().max(60).optional(),
  port: z.coerce.number().int().min(1).max(65535).default(8080),
  serialBaudRate: z.coerce.number().int().default(115200),
  isDefault: z.boolean().default(false),
  liveMode: z.boolean().default(false),
  apiKey: z.string().trim().max(250).optional(),
  webhookSecret: z.string().trim().max(250).optional(),
  metadata: z.record(z.any()).optional(),
});
export type CreatePosTerminalInput = z.infer<typeof createPosTerminalSchema>;

export const updatePosTerminalSchema = createPosTerminalSchema.partial().extend({
  status: z.enum(['online', 'offline', 'busy', 'maintenance']).optional(),
  isActive: z.boolean().optional(),
});
export type UpdatePosTerminalInput = z.infer<typeof updatePosTerminalSchema>;

export const initiatePosChargeSchema = z.object({
  terminalId: z.string().uuid('Select a valid connected POS terminal'),
  folioId: z.string().uuid(),
  amount: z.coerce.number().finite().min(1, 'Amount must be at least ₹1.00').max(100_000_000),
  currency: z.string().default('INR'),
  reference: z.string().optional(),
});
export type InitiatePosChargeInput = z.infer<typeof initiatePosChargeSchema>;

export interface PosChargeResponse {
  status: 'SUCCESS' | 'DECLINED' | 'CANCELLED' | 'TIMEOUT';
  terminalId: string;
  terminalName: string;
  provider: string;
  amount: number;
  currency: string;
  bankRrn: string;
  authCode: string;
  cardBrand: string;
  cardLastFour: string;
  cardholderName?: string;
  batchNumber: string;
  invoiceNumber: string;
  slipData: {
    merchantName: string;
    merchantId?: string;
    terminalId: string;
    dateTime: string;
    aid?: string;
    tvr?: string;
    cardBrand: string;
    maskedPan: string;
    authCode: string;
    rrn: string;
    amount: number;
    currency: string;
    entryMode: 'EMV_CHIP' | 'CONTACTLESS_NFC' | 'MAGSTRIPE';
    verificationMethod: 'PIN_VERIFIED' | 'SIGNATURE_VERIFIED' | 'NO_PIN_NFC';
  };
}

// -------------------------------------------------------------
// Restaurant POS & KOT (Aura Dine) Schemas
// -------------------------------------------------------------

export const kotItemSchema = z.object({
  menuItemId: z.string().uuid(),
  itemName: z.string().trim().min(1).max(120),
  quantity: z.coerce.number().int().min(1).max(50),
  unitPrice: z.coerce.number().finite().min(0).max(1_000_000),
  gstRate: z.coerce.number().finite().default(5.00),
  foodType: z.enum(['veg', 'non_veg', 'egg']).default('veg'),
  specialNotes: z.string().trim().max(200).optional(),
});
export type KotItemInput = z.infer<typeof kotItemSchema>;

export const createKotOrderSchema = z.object({
  outletId: z.string().uuid(),
  tableId: z.string().uuid().optional(),
  reservationId: z.string().uuid().optional(),
  roomNumber: z.string().trim().max(20).optional(),
  orderType: z.enum(['dine_in', 'room_service', 'takeaway', 'delivery', 'aggregator']).default('dine_in'),
  guestName: z.string().trim().max(100).optional(),
  serverName: z.string().trim().max(100).optional(),
  customerPhone: z.string().trim().max(20).optional(),
  specialInstructions: z.string().trim().max(500).optional(),
  items: z.array(kotItemSchema).min(1, 'Order must contain at least 1 food or beverage item'),
});
export type CreateKotOrderInput = z.infer<typeof createKotOrderSchema>;

export const punchKotRoundSchema = z.object({
  items: z.array(kotItemSchema).min(1, 'Round must contain at least 1 food or beverage item'),
  serverName: z.string().trim().max(100).optional(),
  specialInstructions: z.string().trim().max(500).optional(),
});
export type PunchKotRoundInput = z.infer<typeof punchKotRoundSchema>;

export const mergeTablesSchema = z.object({
  sourceTableId: z.string().uuid('Source table ID is required'),
  targetTableId: z.string().uuid('Target table ID is required'),
});
export type MergeTablesInput = z.infer<typeof mergeTablesSchema>;

export const transferTableSchema = z.object({
  fromTableId: z.string().uuid('Current table ID is required'),
  toTableId: z.string().uuid('Destination table ID is required'),
});
export type TransferTableInput = z.infer<typeof transferTableSchema>;

export const adjustKotBillSchema = z.object({
  discountType: z.enum(['none', 'percent', 'flat']).default('none'),
  discountValue: z.coerce.number().finite().min(0).default(0),
  applyServiceCharge: z.boolean().default(false),
  serviceChargePercent: z.coerce.number().finite().min(0).max(30).default(5.0),
  customerName: z.string().trim().max(100).optional(),
  customerPhone: z.string().trim().max(20).optional(),
});
export type AdjustKotBillInput = z.infer<typeof adjustKotBillSchema>;

export const splitKotBillSchema = z.object({
  splitType: z.enum(['equal', 'custom']),
  splitsCount: z.coerce.number().int().min(2).max(10).default(2),
  splits: z.array(z.object({
    splitNumber: z.number().int(),
    amount: z.coerce.number().finite().positive(),
    paymentMethod: z.enum(['cash', 'upi', 'pos_machine', 'room_charge']).default('cash'),
    reservationId: z.string().uuid().optional(),
    roomNumber: z.string().trim().optional(),
  })).optional(),
});
export type SplitKotBillInput = z.infer<typeof splitKotBillSchema>;

export const settleKotSplitSchema = z.object({
  splitId: z.string().uuid(),
  paymentMethod: z.enum(['cash', 'upi', 'pos_machine', 'room_charge']),
  paymentReference: z.string().trim().max(100).optional(),
  reservationId: z.string().uuid().optional(),
  roomNumber: z.string().trim().optional(),
});
export type SettleKotSplitInput = z.infer<typeof settleKotSplitSchema>;

export const updateKotStatusSchema = z.object({
  status: z.enum(['pending', 'preparing', 'ready', 'served', 'settled', 'cancelled']),
});
export type UpdateKotStatusInput = z.infer<typeof updateKotStatusSchema>;

export const chargeKotToRoomSchema = z.object({
  reservationId: z.string().uuid('Valid active room reservation is required'),
  roomNumber: z.string().trim().min(1),
  guestName: z.string().trim().optional(),
});
export type ChargeKotToRoomInput = z.infer<typeof chargeKotToRoomSchema>;

// -------------------------------------------------------------
// Room Keycard & Key Management Schemas
// -------------------------------------------------------------

export const updateRoomKeyStatusSchema = z.object({
  status: z.enum(['in_slot', 'issued_to_guest', 'with_housekeeping', 'lost']),
  issuedToReservationId: z.string().uuid().optional().nullable(),
  issuedToGuestName: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});
export type UpdateRoomKeyStatusInput = z.infer<typeof updateRoomKeyStatusSchema>;

export const encodeKeycardSchema = z.object({
  keyId: z.string().uuid(),
  roomNumber: z.string().trim().min(1),
  guestName: z.string().trim().min(1),
  checkIn: z.string().min(1),
  checkOut: z.string().min(1),
  cardUid: z.string().trim().optional(),
  protocol: z.enum(['mifare_classic_1k', 'mifare_ultralight', 'saflok_ascii', 'salto_virtual']).default('mifare_classic_1k'),
});
export type EncodeKeycardInput = z.infer<typeof encodeKeycardSchema>;

export const updateKeySystemSettingsSchema = z.object({
  keySystemMode: z.enum(['brass_only', 'rfid_only', 'hybrid']),
  enableMobileQr: z.boolean().default(true),
});
export type UpdateKeySystemSettingsInput = z.infer<typeof updateKeySystemSettingsSchema>;

// -------------------------------------------------------------
// Aura Dine: Multi-Outlet F&B Tables, Menus & Outlets Schemas
// -------------------------------------------------------------

export const createRestaurantTableSchema = z.object({
  outletId: z.string().uuid('Valid outlet ID is required'),
  tableNumber: z.string().trim().min(1, 'Table number is required').max(20),
  capacity: z.coerce.number().int().min(1).max(50).default(4),
  section: z.string().trim().min(1).max(50).default('Main AC Hall'),
});
export type CreateRestaurantTableInput = z.infer<typeof createRestaurantTableSchema>;

export const updateRestaurantTableSchema = z.object({
  tableNumber: z.string().trim().min(1).max(20).optional(),
  capacity: z.coerce.number().int().min(1).max(50).optional(),
  section: z.string().trim().min(1).max(50).optional(),
  status: z.enum(['vacant', 'occupied', 'billed']).optional(),
});
export type UpdateRestaurantTableInput = z.infer<typeof updateRestaurantTableSchema>;

export const createMenuCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(100),
  sortOrder: z.coerce.number().int().default(0),
});
export type CreateMenuCategoryInput = z.infer<typeof createMenuCategorySchema>;

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid('Category is required'),
  name: z.string().trim().min(1, 'Dish name is required').max(150),
  itemCode: z.string().trim().max(30).optional(),
  price: z.coerce.number().finite().positive('Price must be greater than 0'),
  foodType: z.enum(['veg', 'non_veg', 'egg']).default('veg'),
  description: z.string().trim().max(300).optional(),
  sacCode: z.string().trim().max(20).default('996331'),
  gstRate: z.coerce.number().finite().default(5.0),
  kitchenStation: z.string().trim().min(1).max(60).optional(),
});
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;

export const createRestaurantOutletSchema = z.object({
  name: z.string().trim().min(1, 'Outlet name is required').max(100),
  code: z.string().trim().min(1).max(30),
  outletType: z.enum(['dine_in', 'bar', 'cafe', 'room_service', 'banquet', 'takeaway']).default('dine_in'),
  serviceChargePercent: z.coerce.number().finite().min(0).max(30).default(5.0),
  fssaiNumber: z.string().trim().max(50).optional(),
  gstin: z.string().trim().max(20).optional(),
  isStandalone: z.boolean().default(false),
  contactPhone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(250).optional(),
});
export type CreateRestaurantOutletInput = z.infer<typeof createRestaurantOutletSchema>;

// -------------------------------------------------------------
// Aura Dine: Swiggy/Zomato Aggregators, Item 86 & Shifts Schemas
// -------------------------------------------------------------

export const updateAggregatorOrderStatusSchema = z.object({
  aggregatorStatus: z.enum(['incoming', 'accepted', 'food_ready', 'dispatched', 'cancelled']),
  preparationTimeMinutes: z.coerce.number().int().min(5).max(120).optional(),
  riderName: z.string().trim().max(100).optional(),
  riderPhone: z.string().trim().max(20).optional(),
  riderStatus: z.enum(['assigning', 'at_restaurant', 'picked_up', 'delivered']).optional(),
});
export type UpdateAggregatorOrderStatusInput = z.infer<typeof updateAggregatorOrderStatusSchema>;

export const toggleMenuItemStockSchema = z.object({
  isOutOfStock: z.boolean(),
  kitchenStation: z.string().trim().min(1).max(60).optional(),
});
export type ToggleMenuItemStockInput = z.infer<typeof toggleMenuItemStockSchema>;

export const closeShiftSchema = z.object({
  shiftId: z.string().uuid(),
  closingCash: z.coerce.number().finite().min(0),
  notes: z.string().trim().max(500).optional(),
});
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const aggregatorItemSchema = z.object({
  menuItemId: z.string().uuid().optional(),
  itemName: z.string().trim().min(1).max(120),
  quantity: z.coerce.number().int().min(1).max(50),
  unitPrice: z.coerce.number().finite().min(0).max(1_000_000),
  foodType: z.enum(['veg', 'non_veg', 'egg']).default('veg'),
  specialNotes: z.string().trim().max(200).optional(),
});
export type AggregatorItemInput = z.infer<typeof aggregatorItemSchema>;

export const simulateAggregatorOrderSchema = z.object({
  outletId: z.string().uuid(),
  brand: z.enum(['swiggy', 'zomato']),
  customerName: z.string().trim().min(1).default('Rohan Sharma'),
  customerPhone: z.string().trim().default('9820011223'),
  deliveryAddress: z.string().trim().default('Apt 402, Sunshine Heights, Marine Drive'),
  items: z.array(aggregatorItemSchema).min(1, 'Order must contain at least 1 dish'),
});
export type SimulateAggregatorOrderInput = z.infer<typeof simulateAggregatorOrderSchema>;

export const updateOutletAggregatorConfigSchema = z.object({
  swiggyRid: z.string().trim().max(100).optional().nullable(),
  swiggyApiKey: z.string().trim().max(250).optional().nullable(),
  swiggyAutoAccept: z.boolean().optional(),
  swiggyDefaultPrepMinutes: z.coerce.number().int().min(5).max(90).optional(),
  zomatoResId: z.string().trim().max(100).optional().nullable(),
  zomatoApiKey: z.string().trim().max(250).optional().nullable(),
  zomatoAutoAccept: z.boolean().optional(),
  zomatoDefaultPrepMinutes: z.coerce.number().int().min(5).max(90).optional(),
});
export type UpdateOutletAggregatorConfigInput = z.infer<typeof updateOutletAggregatorConfigSchema>;







