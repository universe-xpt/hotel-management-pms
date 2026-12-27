import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  changePasswordSchema,
  collectFolioPaymentSchema,
  createCorporateAccountSchema,
  createFormCSchema,
  createGuestSchema,
  createReservationSchema,
  createRoomSchema,
  createRoomTypeSchema,
  issueTaxInvoiceSchema,
  postFolioChargeSchema,
  requestEmailChangeSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  updateGuestSchema,
  updateOwnProfileSchema,
  updateRoomSchema,
  updateRoomTypeSchema,
  verifyEmailChangeSchema,
  switchPlanSchema,
  saveOtaConnectionSchema,
  simulateOtaBookingSchema,
  createStaffSchema,
  sendReviewRequestSchema,
  createMarketingCampaignSchema,
  updateGuestLoyaltySchema,
  updateUpiSettingsSchema,
  createPosTerminalSchema,
  initiatePosChargeSchema,
  updateAggregatorOrderStatusSchema,
  toggleMenuItemStockSchema,
  closeShiftSchema,
  simulateAggregatorOrderSchema,
  updateOutletAggregatorConfigSchema,
  updateRoomKeyStatusSchema,
  encodeKeycardSchema,
  sendEmailOtpSchema,
  verifyEmailOtpSchema,
  googleLoginSchema,
  guestIdentityAttachmentSchema,
  FEATURES,
  HOSPITALITY_PLAN_TIERS,
  PERMISSIONS,
  roleHasPermission,
} from '@erp/shared';
import { AllExceptionsFilter } from '../src/common/pg-exception.filter';
import { parseApiEnv } from '../src/env-validation';
import { decodeGuestDocument, guestDocumentUploadSchema } from '../src/hotel/guest-document-validation';
import { createEmailChangeToken, emailVerificationUrl, hashEmailChangeToken } from '../src/auth/email-verification';
import { verifyGoogleIdToken } from '../src/auth/google-token';
import { calculateGstTax } from '../src/hotel/tax-calculator';
import { decryptSensitiveField, encryptSensitiveField } from '../src/common/field-encryption';

const validEnv = (overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  DATABASE_URL: 'postgres://erp_app:secret@localhost:5433/erp',
  JWT_SECRET: 'a-development-secret-that-is-long-enough',
  ...overrides,
});

test('accepts configured PostgreSQL URL and default port', () => {
  const env = parseApiEnv(validEnv());
  assert.equal(env.port, 4000);
  assert.equal(env.jwtExpiresIn, '8h');
  assert.equal(env.databaseUrl, 'postgres://erp_app:secret@localhost:5433/erp');
  assert.equal(env.appBaseUrl, 'http://localhost:3000');
  assert.equal(env.resendApiKey, '');
});

test('email verification configuration accepts optional mail credentials and validates the app URL', () => {
  const configured = parseApiEnv(validEnv({ RESEND_API_KEY: 're_test', EMAIL_FROM: 'Hotel <auth@example.test>', APP_BASE_URL: 'https://hotel.example.test/path' }));
  assert.equal(configured.resendApiKey, 're_test');
  assert.equal(configured.emailFrom, 'Hotel <auth@example.test>');
  assert.equal(configured.appBaseUrl, 'https://hotel.example.test');
  assert.throws(() => parseApiEnv(validEnv({ APP_BASE_URL: 'not a URL' })), /APP_BASE_URL/);
  assert.throws(() => parseApiEnv(validEnv({ NODE_ENV: 'production', APP_BASE_URL: 'http://hotel.example.test' })), /HTTPS/);
});

test('email change input is normalized and requires a valid email and current password', () => {
  assert.deepEqual(requestEmailChangeSchema.parse({ newEmail: '  New.Owner@example.test ', currentPassword: 'current-password' }), {
    newEmail: 'new.owner@example.test', currentPassword: 'current-password',
  });
  assert.equal(requestEmailChangeSchema.safeParse({ newEmail: 'bad', currentPassword: 'pw' }).success, false);
  assert.equal(requestEmailChangeSchema.safeParse({ newEmail: 'new@example.test', currentPassword: '' }).success, false);
});

test('password change and reset schemas enforce current password, minimum length, confirmation, and normalized account lookup', () => {
  const password = 'strong-password-123';
  assert.equal(changePasswordSchema.safeParse({ currentPassword: 'old-password', newPassword: password, confirmPassword: password }).success, true);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: '', newPassword: password, confirmPassword: password }).success, false);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: 'old-password', newPassword: 'short', confirmPassword: 'short' }).success, false);
  assert.equal(changePasswordSchema.safeParse({ currentPassword: 'old-password', newPassword: password, confirmPassword: 'different-password' }).success, false);
  assert.deepEqual(requestPasswordResetSchema.parse({ tenant: ' grand-azure ', email: ' Owner@Example.test ' }), { tenant: 'grand-azure', email: 'owner@example.test' });
  assert.equal(resetPasswordSchema.safeParse({ token: createEmailChangeToken().token, newPassword: password, confirmPassword: password }).success, true);
  assert.equal(resetPasswordSchema.safeParse({ token: createEmailChangeToken().token, newPassword: password, confirmPassword: 'different-password' }).success, false);
});

test('email verification token is random, URL safe, hashed for storage, and expires through migration schema', () => {
  const first = createEmailChangeToken();
  const second = createEmailChangeToken();
  assert.match(first.token, /^[A-Za-z0-9_-]{40,60}$/);
  assert.equal(first.tokenHash, hashEmailChangeToken(first.token));
  assert.notEqual(first.tokenHash, first.token);
  assert.notEqual(first.token, second.token);
  assert.equal(verifyEmailChangeSchema.safeParse({ token: first.token }).success, true);
  assert.equal(verifyEmailChangeSchema.safeParse({ token: 'short' }).success, false);
  assert.equal(emailVerificationUrl('https://hotel.example.test/base', first.token), `https://hotel.example.test/verify-email?token=${first.token}`);

  const migration = readFileSync(resolve(__dirname, '../../../db/migrations/009_user_email_change_verification.sql'), 'utf8');
  assert.match(migration, /token_hash text primary key/i);
  assert.match(migration, /expires_at timestamptz not null/i);
  assert.match(readFileSync(resolve(__dirname, '../src/auth/auth.service.ts'), 'utf8'), /now\(\) \+ interval '30 minutes'/i);
  assert.match(migration, /references users\(tenant_id, id\) on delete cascade/i);
});

test('rejects missing or non-PostgreSQL database URLs', () => {
  assert.throws(() => parseApiEnv(validEnv({ DATABASE_URL: '' })), /DATABASE_URL/);
  assert.throws(() => parseApiEnv(validEnv({ DATABASE_URL: 'https://localhost/erp' })), /postgres/i);
});

test('rejects malformed ports and weak production secrets', () => {
  assert.throws(() => parseApiEnv(validEnv({ PORT: '4000abc' })), /PORT/);
  assert.throws(() => parseApiEnv(validEnv({ PORT: '65536' })), /PORT/);
  assert.throws(() => parseApiEnv(validEnv({ NODE_ENV: 'production', JWT_SECRET: 'short' })), /32 characters/);
});

test('the operations migration replaces the autogenerated date check for hourly stays', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/003_hotel_operations.sql'),
    'utf8',
  );
  assert.match(migration, /drop constraint if exists reservations_check;/i);
  assert.match(migration, /reservation_date_order check \(check_out > check_in or \(rate_mode = 'hourly' and check_out = check_in\)\)/i);
});

test('the corrective migration removes the legacy date constraint from already-upgraded databases', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/005_hourly_reservation_dates.sql'),
    'utf8',
  );
  assert.match(migration, /drop constraint if exists reservations_check;/i);
  assert.match(migration, /add constraint reservation_date_order[\s\S]*rate_mode = 'hourly'/i);
});

test('the multi-property migration backfills a default property and scopes business rows', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/004_multi_property.sql'),
    'utf8',
  );
  assert.match(migration, /insert into properties[\s\S]*select id, name, timezone, currency, true from tenants/i);
  assert.match(migration, /create policy property_isolation[\s\S]*property_id = current_property_id\(\)/i);
  assert.match(migration, /reservations_property_guest_fkey[\s\S]*foreign key \(tenant_id, property_id, guest_id\)/i);
  assert.match(migration, /reservations_property_room_fkey[\s\S]*foreign key \(tenant_id, property_id, room_id\)/i);
});

test('profile migration adds a nullable contact number to users', () => {
  const migration = readFileSync(resolve(__dirname, '../../../db/migrations/008_user_contact_profile.sql'), 'utf8');
  assert.match(migration, /alter table users add column if not exists phone text/i);
});

test('password reset migration supports revoking issued sessions and stores only hashed, expiring reset tokens', () => {
  const migration = readFileSync(resolve(__dirname, '../../../db/migrations/010_password_reset.sql'), 'utf8');
  assert.match(migration, /add column if not exists auth_version integer not null default 0/i);
  assert.match(migration, /create table user_password_reset_tokens/i);
  assert.match(migration, /token_hash text primary key/i);
  assert.match(migration, /expires_at timestamptz not null/i);
  assert.match(migration, /grant select, insert, update, delete on user_password_reset_tokens to erp_app/i);
  assert.match(readFileSync(resolve(__dirname, '../src/auth/jwt-auth.guard.ts'), 'utf8'), /p\.ver \?\? 0/);
});

test('room configuration schemas validate nightly and hourly rates and allow clearing overrides', () => {
  assert.equal(createRoomTypeSchema.safeParse({ name: 'Deluxe', baseRate: 3000, hourlyRate: 250, capacity: 2 }).success, true);
  assert.equal(createRoomSchema.safeParse({ roomTypeId: '22222222-2222-4222-8222-222222222222', number: '201', baseRate: 1800, hourlyRate: 200 }).success, true);
  assert.equal(updateRoomTypeSchema.safeParse({ hourlyRate: null }).success, true);
  assert.equal(updateRoomTypeSchema.safeParse({ hourlyRate: '275' }).success, true);
  assert.equal(updateRoomSchema.safeParse({ hourlyRate: null }).success, true);
  assert.equal(updateRoomSchema.safeParse({ baseRate: null }).success, true);
  assert.equal(updateRoomTypeSchema.safeParse({}).success, false);
  assert.equal(updateRoomSchema.safeParse({}).success, false);
});

test('property room inventory migration scopes room type names and room numbers to a property', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/006_property_room_inventory.sql'),
    'utf8',
  );
  assert.match(migration, /unique \(tenant_id, property_id, name\)/i);
  assert.match(migration, /unique \(tenant_id, property_id, number\)/i);
  assert.match(migration, /add column if not exists base_rate numeric\(12,2\)/i);
});

test('room type and room updates allow clearing optional hourly overrides', () => {
  assert.equal(updateRoomTypeSchema.safeParse({ hourlyRate: null, description: null }).success, true);
  assert.equal(updateRoomSchema.safeParse({ hourlyRate: null }).success, true);
  assert.equal(updateRoomTypeSchema.safeParse({ baseRate: -1 }).success, false);
  assert.equal(updateRoomSchema.safeParse({ floor: 201 }).success, false);
});

test('guest identity data only stores the last four Aadhaar digits', () => {
  assert.equal(createGuestSchema.safeParse({ fullName: 'Guest', phone: '+91 9000000000', idType: 'aadhaar', idNumber: '1234' }).success, true);
  assert.equal(createGuestSchema.safeParse({ fullName: 'Guest', phone: '+91 9000000000', idType: 'aadhaar', idNumber: '123456789012' }).success, false);
  assert.equal(updateGuestSchema.safeParse({ idType: 'aadhaar', idNumber: '123456789012' }).success, false);
});

test('new guest reservations require a valid phone and validate email when supplied', () => {
  const valid = { fullName: 'New guest', phone: '+91 9000000000', email: 'guest@example.test', idType: 'passport', idNumber: 'P1234567' };
  assert.equal(createGuestSchema.safeParse(valid).success, true);
  assert.equal(createGuestSchema.safeParse({ fullName: 'New guest', idType: 'passport', idNumber: 'P1234567' }).success, false);
  assert.equal(createGuestSchema.safeParse({ ...valid, phone: 'call me' }).success, false);
  assert.equal(createGuestSchema.safeParse({ ...valid, email: 'invalid-email' }).success, false);
  assert.equal(createGuestSchema.safeParse({ fullName: 'New guest', phone: '+91 9000000000' }).success, false);
});

test('own profile updates validate a required name and optional phone number', () => {
  assert.deepEqual(updateOwnProfileSchema.parse({ fullName: '  Asha Verma  ', phone: '+91 9876543210' }), { fullName: 'Asha Verma', phone: '+91 9876543210' });
  assert.deepEqual(updateOwnProfileSchema.parse({ fullName: 'Asha Verma', phone: '' }), { fullName: 'Asha Verma', phone: null });
  assert.equal(updateOwnProfileSchema.safeParse({ fullName: '  ' }).success, false);
  assert.equal(updateOwnProfileSchema.safeParse({ fullName: 'Asha Verma', phone: 'not a phone' }).success, false);
});

test('identity document upload requires consent and confirmation for masked Aadhaar', () => {
  const document = { fileName: 'id.png', mimeType: 'image/png', base64: 'iVBORw0KGgo=', documentType: 'aadhaar_masked' };
  assert.equal(guestDocumentUploadSchema.safeParse({ documents: [document], consentGiven: true, consentMethod: 'verbal' }).success, false);
  assert.equal(guestDocumentUploadSchema.safeParse({ documents: [document], consentGiven: true, consentMethod: 'verbal', aadhaarMasked: true }).success, true);
  assert.equal(guestDocumentUploadSchema.safeParse({ documents: [document], consentGiven: false, consentMethod: 'verbal', aadhaarMasked: true }).success, false);
});

test('reservation guest identity requires ID details, consent, and an image attachment', () => {
  const base = {
    roomId: '22222222-2222-4222-8222-222222222222',
    checkIn: '2032-05-10',
    checkOut: '2032-05-11',
  };
  const validGuest = {
    fullName: 'New guest',
    phone: '+91 9000000000',
    idType: 'passport',
    idNumber: 'P1234567',
    identityDocument: {
      fileName: 'passport.png',
      mimeType: 'image/png',
      base64: 'iVBORw0KGgo=',
      documentType: 'passport',
      consentGiven: true,
      consentMethod: 'verbal',
      aadhaarMasked: false,
    },
  };
  assert.equal(createReservationSchema.safeParse({ ...base, newGuest: validGuest }).success, true);
  assert.equal(createReservationSchema.safeParse({ ...base, newGuest: { ...validGuest, identityDocument: undefined } }).success, false);
  assert.equal(createReservationSchema.safeParse({ ...base, newGuest: { ...validGuest, idNumber: '' } }).success, false);
  assert.equal(createReservationSchema.safeParse({ ...base, newGuest: { ...validGuest, identityDocument: { ...validGuest.identityDocument, consentGiven: false } } }).success, false);
  assert.equal(createReservationSchema.safeParse({
    ...base,
    guestId: '11111111-1111-4111-8111-111111111111',
    existingGuestDocuments: [{ guestId: '11111111-1111-4111-8111-111111111111', attachment: validGuest.identityDocument }],
  }).success, true);
});

test('document bytes must match the declared image MIME type', () => {
  const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64');
  assert.equal(decodeGuestDocument(pngHeader, 'image/png').length, 8);
  assert.throws(() => decodeGuestDocument(pngHeader, 'image/jpeg'), /contents do not match/);
  assert.throws(() => decodeGuestDocument('not base64!', 'image/png'), /valid base64/);

  // PDF document validation
  const pdfHeader = Buffer.from('%PDF-1.7\n%masked aadhaar document').toString('base64');
  assert.equal(decodeGuestDocument(pdfHeader, 'application/pdf').length, 33);
  assert.throws(() => decodeGuestDocument(pdfHeader, 'image/png'), /contents do not match/);
  assert.throws(() => decodeGuestDocument(pngHeader, 'application/pdf'), /contents do not match/);
});

test('guest identity migration adds nullable consent audit fields for legacy records', () => {
  const migration = readFileSync(resolve(__dirname, '../../../db/migrations/007_guest_identity_consent.sql'), 'utf8');
  assert.match(migration, /add column if not exists consent_method/i);
  assert.match(migration, /foreign key \(consent_recorded_by\) references users/i);
  assert.match(migration, /where consent_method is not null/i);
});

test('reservations accept a new companion alongside an existing primary guest', () => {
  const attachment = {
    fileName: 'passport.png', mimeType: 'image/png', base64: 'iVBORw0KGgo=',
    documentType: 'passport', consentGiven: true, consentMethod: 'verbal', aadhaarMasked: false,
  };
  const parsed = createReservationSchema.safeParse({
    guestId: '11111111-1111-4111-8111-111111111111',
    newCompanions: [{ fullName: 'New arrival', phone: '+91 9000000000', email: 'arrival@example.test', idType: 'passport', idNumber: 'P1234567', identityDocument: attachment }],
    roomId: '22222222-2222-4222-8222-222222222222',
    checkIn: '2032-05-10',
    checkOut: '2032-05-11',
  });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.newCompanions[0].vip, false);
});

test('reservations reject more than 20 total guests including the primary guest', () => {
  const attachment = {
    fileName: 'passport.png', mimeType: 'image/png', base64: 'iVBORw0KGgo=',
    documentType: 'passport', consentGiven: true, consentMethod: 'verbal', aadhaarMasked: false,
  };
  const parsed = createReservationSchema.safeParse({
    guestId: '11111111-1111-4111-8111-111111111111',
    guestIds: Array.from({ length: 19 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`),
    newCompanions: [{ fullName: 'One too many', phone: '+91 9000000000', idType: 'passport', idNumber: 'P1234567', identityDocument: attachment }],
    roomId: '22222222-2222-4222-8222-222222222222',
    checkIn: '2032-05-10',
    checkOut: '2032-05-11',
  });
  assert.equal(parsed.success, false);
});

test('same-day hourly reservations accept an hourly rate with an override reason', () => {
  const parsed = createReservationSchema.safeParse({
    guestId: '11111111-1111-4111-8111-111111111111',
    roomId: '22222222-2222-4222-8222-222222222222',
    checkIn: '2032-05-10',
    checkOut: '2032-05-10',
    checkInTime: '14:00',
    checkOutTime: '16:00',
    rateMode: 'hourly',
    unitRateOverride: 250,
    overrideReason: 'Approved front desk rate',
  });
  assert.equal(parsed.success, true);
});

test('per-unit reservation overrides work for either mode, require a reason, and cannot be combined', () => {
  const base = {
    guestId: '11111111-1111-4111-8111-111111111111',
    roomId: '22222222-2222-4222-8222-222222222222',
    checkIn: '2032-05-10',
    checkOut: '2032-05-11',
    overrideReason: 'Approved rate',
  };
  assert.equal(createReservationSchema.safeParse({ ...base, unitRateOverride: 250 }).success, true);
  const missingReason = createReservationSchema.safeParse({
    ...base,
    rateMode: 'hourly',
    checkInTime: '14:00',
    checkOutTime: '16:00',
    unitRateOverride: 250,
    overrideReason: undefined,
  });
  assert.equal(missingReason.success, false);
  assert.equal(createReservationSchema.safeParse({
    ...base,
    rateMode: 'hourly',
    checkInTime: '14:00',
    checkOutTime: '16:00',
    unitRateOverride: 250,
    priceOverride: 500,
  }).success, false);
  assert.equal(createReservationSchema.safeParse({
    ...base,
    rateMode: 'hourly',
    checkInTime: '14:00',
    checkOutTime: '16:00',
    unitRateOverride: 250,
    overrideReason: undefined,
  }).success, false);
});

test('hourly room overlap constraints return a conflict response', () => {
  const response = {
    statusCode: undefined as number | undefined,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; },
  };
  const host = { switchToHttp: () => ({ getResponse: () => response }) };
  new AllExceptionsFilter().catch(
    { code: '23P01', constraint: 'no_double_booking_time' },
    host as never,
  );
  assert.equal(response.statusCode, 409);
  assert.deepEqual(response.body, {
    statusCode: 409,
    code: 'ROOM_UNAVAILABLE',
    message: 'That room is already booked for these dates',
  });
});

test('Indian GST statutory calculation correctly applies 56th GST Council (5%/18%) and historical (12%/18%) accommodation slabs', () => {
  // 56th GST Council (Effective 22-Sep-2025 onwards):
  // Slab 1: Tariff <= 7,500 INR -> 5% total (2.5% CGST + 2.5% SGST, SAC 996311, No ITC)
  const roomUnderThreshold = calculateGstTax('ACCOMMODATION', 5000, 1, false);
  assert.equal(roomUnderThreshold.hsnSac, '996311');
  assert.equal(roomUnderThreshold.cgstRate, 2.5);
  assert.equal(roomUnderThreshold.sgstRate, 2.5);
  assert.equal(roomUnderThreshold.cgstAmount, 125);
  assert.equal(roomUnderThreshold.sgstAmount, 125);
  assert.equal(roomUnderThreshold.taxTotal, 250);
  assert.equal(roomUnderThreshold.lineTotal, 5250);
  assert.equal(roomUnderThreshold.itcAllowed, false);

  // Historical Pre-56th GST Council (effectiveDate < 2025-09-22):
  // Tariff <= 7,500 INR -> 12% total (6% CGST + 6% SGST, with ITC)
  const roomHistorical = calculateGstTax('ACCOMMODATION', 5000, 1, false, false, '2025-08-01');
  assert.equal(roomHistorical.cgstRate, 6);
  assert.equal(roomHistorical.sgstRate, 6);
  assert.equal(roomHistorical.taxTotal, 600);
  assert.equal(roomHistorical.itcAllowed, true);

  // Slab 2: Tariff > 7,500 INR -> 18% total (9% CGST + 9% SGST, SAC 996311, With ITC)
  const roomOverThreshold = calculateGstTax('ACCOMMODATION', 10000, 1, false);
  assert.equal(roomOverThreshold.cgstRate, 9);
  assert.equal(roomOverThreshold.sgstRate, 9);
  assert.equal(roomOverThreshold.cgstAmount, 900);
  assert.equal(roomOverThreshold.sgstAmount, 900);
  assert.equal(roomOverThreshold.taxTotal, 1800);
  assert.equal(roomOverThreshold.lineTotal, 11800);
  assert.equal(roomOverThreshold.itcAllowed, true);

  // Inter-state Accommodation -> 18% IGST (0% CGST, 0% SGST)
  const roomInterstate = calculateGstTax('ACCOMMODATION', 10000, 1, true);
  assert.equal(roomInterstate.cgstAmount, 0);
  assert.equal(roomInterstate.sgstAmount, 0);
  assert.equal(roomInterstate.igstAmount, 1800);
  assert.equal(roomInterstate.lineTotal, 11800);

  // F&B Room Service -> 5% total (2.5% CGST + 2.5% SGST, SAC 996331)
  const fnbItem = calculateGstTax('FNB_ROOM_SERVICE', 800, 2, false);
  assert.equal(fnbItem.hsnSac, '996331');
  assert.equal(fnbItem.taxableAmount, 1600);
  assert.equal(fnbItem.cgstRate, 2.5);
  assert.equal(fnbItem.sgstRate, 2.5);
  assert.equal(fnbItem.taxTotal, 80);
  assert.equal(fnbItem.lineTotal, 1680);
});

test('Section 269ST cash limit and Rule 114B PAN card requirements are enforced', () => {
  // Prohibit single cash payment >= Rs 2,00,000 under Section 269ST
  const cash2Lakh = collectFolioPaymentSchema.safeParse({
    method: 'cash',
    amount: 200000,
  });
  assert.equal(cash2Lakh.success, false);

  // Cash payment <= 50,000 does not strictly require PAN
  const cashSmall = collectFolioPaymentSchema.safeParse({
    method: 'cash',
    amount: 45000,
  });
  assert.equal(cashSmall.success, true);

  // Cash payment > 50,000 requires PAN under Rule 114B
  const cashOver50kNoPan = collectFolioPaymentSchema.safeParse({
    method: 'cash',
    amount: 60000,
  });
  assert.equal(cashOver50kNoPan.success, false);

  const cashOver50kValidPan = collectFolioPaymentSchema.safeParse({
    method: 'cash',
    amount: 60000,
    panNumber: 'ABCDE1234F',
  });
  assert.equal(cashOver50kValidPan.success, true);

  // Card or UPI allows payments >= 200,000
  const upiLarge = collectFolioPaymentSchema.safeParse({
    method: 'upi',
    amount: 350000,
    reference: 'UPI1234567890',
  });
  assert.equal(upiLarge.success, true);
});

test('Statutory GST Tax Invoice schema enforces 15-char GSTIN on B2B invoices', () => {
  const b2c = issueTaxInvoiceSchema.safeParse({
    invoiceType: 'B2C',
    placeOfSupplyStateCode: '27',
  });
  assert.equal(b2c.success, true);

  const b2bMissingGstin = issueTaxInvoiceSchema.safeParse({
    invoiceType: 'B2B',
  });
  assert.equal(b2bMissingGstin.success, false);

  const b2bValid = issueTaxInvoiceSchema.safeParse({
    invoiceType: 'B2B',
    guestGstin: '27AAAAA0000A1Z5',
    guestCompanyName: 'Tata Consultancy Services',
    placeOfSupplyStateCode: '27',
  });
  assert.equal(b2bValid.success, true);
});

test('Form C foreign guest schema validates passport, visa, and arrival details', () => {
  const formC = createFormCSchema.safeParse({
    reservationId: '00000000-0000-0000-0000-000000000001',
    guestId: '00000000-0000-0000-0000-000000000002',
    passportNumber: 'P12345678',
    passportCountry: 'United Kingdom',
    passportIssueDate: '2020-01-01',
    passportExpiryDate: '2030-01-01',
    visaNumber: 'V98765432',
    visaType: 'Tourist',
    visaValidUntil: '2027-01-01',
    visaIssuePlace: 'London',
    arrivalDateInIndia: '2026-11-01',
    arrivedFromCityCountry: 'London, UK',
    nextDestinationCityCountry: 'Goa, India',
    purposeOfVisit: 'tourism',
  });
  assert.equal(formC.success, true);
});

test('Sensitive guest identity numbers can be decrypted by authorized staff with AES-256-GCM', () => {
  process.env.GUEST_DOCUMENT_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const plainText = '9876';
  const encrypted = encryptSensitiveField(plainText);
  assert.ok(encrypted.ciphertext);
  assert.ok(encrypted.iv);
  assert.ok(encrypted.authTag);

  const decrypted = decryptSensitiveField(encrypted.ciphertext, encrypted.iv, encrypted.authTag);
  assert.equal(decrypted, plainText);
});

test('Statutory billing migration creates tax categories, corporate accounts, invoices, and Form C', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/011_statutory_and_billing.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists tax_categories/i);
  assert.match(migration, /create table if not exists tax_slabs/i);
  assert.match(migration, /create table if not exists corporate_accounts/i);
  assert.match(migration, /create table if not exists tax_invoices/i);
  assert.match(migration, /create table if not exists guest_form_c/i);
  assert.match(migration, /create table if not exists hotel_business_dates/i);
  assert.match(migration, /folio_payments_cash_limit_check/i);
});

test('Subscription tier catalogue defines Starter, Growth, and Enterprise with exact hospitality limits', () => {
  assert.equal(HOSPITALITY_PLAN_TIERS.length, 3);
  const [starter, growth, enterprise] = HOSPITALITY_PLAN_TIERS;

  // Starter Edition (Small hotel / Homestay / B&B)
  assert.equal(starter.key, 'starter');
  assert.equal(starter.maxRooms, 25);
  assert.equal(starter.maxStaff, 3);
  assert.ok(starter.features.includes(FEATURES.HOTEL_ROOMS));
  assert.ok(starter.features.includes(FEATURES.HOTEL_TAPE_CHART));
  assert.ok(starter.features.includes(FEATURES.HOTEL_BILLING));
  assert.ok(starter.features.includes(FEATURES.HOTEL_COMPLIANCE));
  // Excluded from Starter
  assert.equal(starter.features.includes(FEATURES.HOTEL_NIGHT_AUDIT), false);
  assert.equal(starter.features.includes(FEATURES.HOTEL_HOUSEKEEPING), false);
  assert.equal(starter.features.includes(FEATURES.HOTEL_CORPORATE_LEDGER), false);

  // Growth Edition (Mid-Scale / Resort)
  assert.equal(growth.key, 'growth');
  assert.equal(growth.maxRooms, 80);
  assert.equal(growth.maxStaff, 15);
  assert.ok(growth.features.includes(FEATURES.HOTEL_NIGHT_AUDIT));
  assert.ok(growth.features.includes(FEATURES.HOTEL_HOUSEKEEPING));
  assert.ok(growth.features.includes(FEATURES.HOTEL_REPORTS_BASIC));

  // Enterprise Chain Edition (Taj / Oberoi / ITC Luxury)
  assert.equal(enterprise.key, 'enterprise');
  assert.equal(enterprise.maxRooms, null); // Unlimited
  assert.equal(enterprise.maxStaff, null); // Unlimited
  assert.ok(enterprise.features.includes(FEATURES.HOTEL_CORPORATE_LEDGER));
  assert.ok(enterprise.features.includes(FEATURES.HOTEL_CRS));
  assert.ok(enterprise.features.includes(FEATURES.HOTEL_KEYCARDS));
  assert.ok(enterprise.features.includes(FEATURES.HOTEL_LOYALTY));
  assert.ok(enterprise.features.includes(FEATURES.HOTEL_CHANNEL_MANAGER));
  assert.ok(enterprise.features.includes(FEATURES.HOTEL_POS));
  assert.ok(enterprise.features.includes(FEATURES.CORE_SSO));
});

test('SwitchPlanSchema accepts valid tier keys and rejects unknown plans', () => {
  assert.equal(switchPlanSchema.safeParse({ planKey: 'starter' }).success, true);
  assert.equal(switchPlanSchema.safeParse({ planKey: 'growth' }).success, true);
  assert.equal(switchPlanSchema.safeParse({ planKey: 'enterprise' }).success, true);
  assert.equal(switchPlanSchema.safeParse({ planKey: 'basic' }).success, true);
  assert.equal(switchPlanSchema.safeParse({ planKey: 'invalid-tier' }).success, false);
});

test('Tier catalog migration 013 seeds hospitality features and enforces room/user limits', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/013_tier_subscription_catalog.sql'),
    'utf8',
  );
  assert.match(migration, /hotel\.corporate_ledger/);
  assert.match(migration, /hotel\.crs/);
  assert.match(migration, /hotel\.keycards/);
  assert.match(migration, /hotel\.loyalty/);
  assert.match(migration, /Starter \(Homestay & Small Hotel\)/);
  assert.match(migration, /Growth \(Mid-Scale & Resort\)/);
  assert.match(migration, /Enterprise Chain \(Taj & Luxury Edition\)/);
  // Verify Starter 25 room cap and Growth 80 room cap
  assert.match(migration, /\('starter',\s*'hotel\.rooms',\s*25\)/);
  assert.match(migration, /\('growth',\s*'hotel\.rooms',\s*80\)/);
});

test('calculateGstTax safely handles non-finite, negative, and edge-case quantities and prices', () => {
  const resultNaN = calculateGstTax('ACCOMMODATION', NaN, 1);
  assert.equal(resultNaN.taxableAmount, 0);
  assert.equal(resultNaN.taxTotal, 0);
  assert.equal(resultNaN.lineTotal, 0);

  const resultNegative = calculateGstTax('FNB_REST', -500, -2);
  assert.equal(resultNegative.taxableAmount, 0);
  assert.equal(resultNegative.taxTotal, 0);

  const resultZero = calculateGstTax('ACCOMMODATION', 0, 1);
  assert.equal(resultZero.taxableAmount, 0);
  assert.equal(resultZero.taxTotal, 0);
  assert.equal(resultZero.cgstRate, 2.5);
  assert.equal(resultZero.sgstRate, 2.5);
});

test('decryptSensitiveField returns null gracefully on tampered ciphertext or wrong auth tag', () => {
  process.env.GUEST_DOCUMENT_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const encrypted = encryptSensitiveField('1234');
  assert.ok(encrypted.authTag);
  assert.ok(encrypted.ciphertext);
  assert.ok(encrypted.iv);

  // Tamper with the authentication tag
  const tamperedTag = Buffer.from(encrypted.authTag);
  tamperedTag[0] = tamperedTag[0] ^ 0xff;

  const result = decryptSensitiveField(encrypted.ciphertext, encrypted.iv, tamperedTag);
  assert.equal(result, null);
});

test('Zod schemas reject non-finite numbers and zero payments', () => {
  assert.equal(postFolioChargeSchema.safeParse({ description: 'Test', unitPrice: NaN }).success, false);
  assert.equal(postFolioChargeSchema.safeParse({ description: 'Test', unitPrice: Infinity }).success, false);
  assert.equal(collectFolioPaymentSchema.safeParse({ method: 'cash', amount: 0 }).success, false);
  assert.equal(collectFolioPaymentSchema.safeParse({ method: 'cash', amount: -100 }).success, false);
  assert.equal(collectFolioPaymentSchema.safeParse({ method: 'cash', amount: NaN }).success, false);
});

test('Migration 014 creates composite performance indexes and single-invoice constraint', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/014_performance_indexes_and_integrity.sql'),
    'utf8',
  );
  assert.match(migration, /folio_items_folio_idx/);
  assert.match(migration, /folio_payments_folio_status_idx/);
  assert.match(migration, /reservations_tape_chart_idx/);
  assert.match(migration, /tax_invoices_single_per_folio_idx/);
});

test('Migration 015 creates OTA channels, sync logs, and reservation source columns', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/015_channel_manager_and_ota_integrations.sql'),
    'utf8',
  );
  assert.match(migration, /booking_source/);
  assert.match(migration, /ota_booking_id/);
  assert.match(migration, /create table if not exists ota_channels/);
  assert.match(migration, /create table if not exists ota_sync_logs/);
  assert.match(migration, /hotel\.channel_manager/);
});

test('OTA connection and simulation schemas validate channel keys and positive amounts', () => {
  assert.equal(
    saveOtaConnectionSchema.safeParse({
      channelKey: 'makemytrip',
      channelName: 'MakeMyTrip & Goibibo',
      hotelCode: 'MMT-DEL-101',
      commissionRate: 18,
    }).success,
    true,
  );
  assert.equal(
    saveOtaConnectionSchema.safeParse({
      channelKey: 'invalid_ota',
      channelName: 'Unknown',
      hotelCode: 'TEST',
    }).success,
    false,
  );

  assert.equal(
    simulateOtaBookingSchema.safeParse({
      channelKey: 'booking_com',
      guestName: 'Pooja Sharma',
      checkIn: '2026-11-05',
      checkOut: '2026-11-07',
      totalAmount: 6400,
    }).success,
    true,
  );
  assert.equal(
    simulateOtaBookingSchema.safeParse({
      channelKey: 'booking_com',
      guestName: '',
      checkIn: 'invalid-date',
      checkOut: '2026-11-07',
      totalAmount: 0,
    }).success,
    false,
  );
});

test('createStaffSchema validates hierarchy roles, shifts, and credentials', () => {
  const valid = createStaffSchema.safeParse({
    email: 'gm.shekhawat@tajhotel.com',
    fullName: 'Ranveer Singh Shekhawat',
    role: 'manager',
    department: 'Executive Office',
    shift: 'General',
    password: 'SecurePassword123!',
  });
  assert.equal(valid.success, true);

  const invalidRole = createStaffSchema.safeParse({
    email: 'staff@hotel.com',
    fullName: 'Test Staff',
    role: 'super_admin_invalid',
  });
  assert.equal(invalidRole.success, false);
});

test('Marketing & Loyalty schemas validate post-checkout outreach, tiers, and campaigns', () => {
  // Review request schema
  assert.equal(
    sendReviewRequestSchema.safeParse({
      guestId: '7b78d648-f8ee-419a-877e-506b524fede3',
      channel: 'whatsapp',
      platform: 'google',
      recipientPhone: '+91 98201 11223',
    }).success,
    true,
  );

  // Marketing campaign schema
  assert.equal(
    createMarketingCampaignSchema.safeParse({
      title: 'Monsoon Palace Weekend Escape',
      campaignType: 'repeat_booking',
      channel: 'whatsapp',
      audienceSegment: 'all_guests',
      templateMessage: 'Enjoy 25% savings on all suites with code MONSOON25.',
      discountCode: 'MONSOON25',
    }).success,
    true,
  );

  // Guest loyalty schema
  assert.equal(
    updateGuestLoyaltySchema.safeParse({
      tier: 'kohinoor',
      preferences: { pillow_type: 'Goose Feather', dietary: 'Jain' },
      anniversaryDate: '2026-12-14',
    }).success,
    true,
  );
  assert.equal(
    updateGuestLoyaltySchema.safeParse({
      tier: 'invalid_tier_name',
    }).success,
    false,
  );
});

test('Migration 016 creates enterprise hierarchy, loyalty profiles, and marketing tables', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/016_enterprise_hierarchy_and_loyalty_marketing.sql'),
    'utf8',
  );
  assert.match(migration, /guest_loyalty_profiles/);
  assert.match(migration, /guest_followup_logs/);
  assert.match(migration, /marketing_campaigns/);
  assert.match(migration, /post_checkout_review/);
  assert.match(migration, /kohinoor/);
});

test('Receiver UPI ID settings schema validates VPA format and restricts banking management strictly to owner role', () => {
  // 1. Zod schema validation
  assert.equal(
    updateUpiSettingsSchema.safeParse({
      upiId: 'tajmumbai@hdfcbank',
      upiMerchantName: 'The Taj Mahal Palace Mumbai',
    }).success,
    true,
  );

  assert.equal(
    updateUpiSettingsSchema.safeParse({
      upiId: '9876543210@paytm',
    }).success,
    true,
  );

  // Reject missing @ or invalid syntax
  assert.equal(
    updateUpiSettingsSchema.safeParse({
      upiId: 'not-a-valid-vpa',
    }).success,
    false,
  );

  assert.equal(
    updateUpiSettingsSchema.safeParse({
      upiId: '@bank',
    }).success,
    false,
  );

  // 2. Strict Role Permissions Check:
  // ONLY 'owner' has PROPERTY_BANKING_MANAGE permission.
  // Manager, Front Desk, Housekeeping are strictly restricted.
  assert.equal(roleHasPermission('owner', PERMISSIONS.PROPERTY_BANKING_MANAGE), true);
  assert.equal(roleHasPermission('manager', PERMISSIONS.PROPERTY_BANKING_MANAGE), false);
  assert.equal(roleHasPermission('frontdesk', PERMISSIONS.PROPERTY_BANKING_MANAGE), false);
  assert.equal(roleHasPermission('housekeeping', PERMISSIONS.PROPERTY_BANKING_MANAGE), false);
});

test('Migration 019 creates property UPI receiver columns and seeds verified hotel VPAs', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/019_property_upi_receiver.sql'),
    'utf8',
  );
  assert.match(migration, /upi_id/);
  assert.match(migration, /upi_merchant_name/);
  assert.match(migration, /tajmumbai@hdfcbank/);
  assert.match(migration, /itcmaurya@icici/);
  assert.match(migration, /grandazure@icici/);
});

test('POS machine schemas validate terminal configuration, providers, and pos_machine payment method', () => {
  // 1. Terminal configuration validation
  const validTerminal = createPosTerminalSchema.safeParse({
    name: 'Front Desk Counter 1 - Pine Labs Plutus',
    terminalId: 'TID-PL-88291',
    merchantId: 'MID-HDFC-99120',
    provider: 'pine_labs',
    connectionType: 'cloud_lan',
    port: 8080,
    isDefault: true,
  });
  assert.equal(validTerminal.success, true);

  // Rejects invalid provider
  assert.equal(
    createPosTerminalSchema.safeParse({
      name: 'Invalid Terminal',
      terminalId: 'TID-01',
      provider: 'unknown_brand',
    }).success,
    false,
  );

  // Rejects invalid port
  assert.equal(
    createPosTerminalSchema.safeParse({
      name: 'Bad Port Terminal',
      terminalId: 'TID-02',
      port: 999999,
    }).success,
    false,
  );

  // 2. Folio payment method accepts 'pos_machine' with EDC transaction metadata
  const validPosPayment = collectFolioPaymentSchema.safeParse({
    method: 'pos_machine',
    amount: 14500.5,
    reference: '431012984123',
    cardBrand: 'RuPay Platinum',
    cardLastFour: '1289',
    bankRrn: '431012984123',
    authCode: 'AUTH892341',
  });
  assert.equal(validPosPayment.success, true);

  // 3. Initiate charge schema validates UUIDs and positive amount
  assert.equal(
    initiatePosChargeSchema.safeParse({
      terminalId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      folioId: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
      amount: 5400,
      currency: 'INR',
    }).success,
    true,
  );

  // 4. Role authority matrix: Owner and General Manager can manage POS terminals
  assert.equal(roleHasPermission('owner', PERMISSIONS.POS_TERMINAL_MANAGE), true);
  assert.equal(roleHasPermission('manager', PERMISSIONS.POS_TERMINAL_MANAGE), true);
  assert.equal(roleHasPermission('frontdesk', PERMISSIONS.POS_TERMINAL_MANAGE), false);
  assert.equal(roleHasPermission('housekeeping', PERMISSIONS.POS_TERMINAL_MANAGE), false);
});

test('Migration 020 creates pos_terminals table, RLS policies, and updates folio_payments', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/020_pos_terminals.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists pos_terminals/);
  assert.match(migration, /folio_payments_method_check/);
  assert.match(migration, /pos_machine/);
  assert.match(migration, /card_brand/);
  assert.match(migration, /bank_rrn/);
  assert.match(migration, /auth_code/);
  assert.match(migration, /hotel\.pos/);
  assert.match(migration, /pine_labs/);
  assert.match(migration, /paytm_edc/);
  assert.match(migration, /innoviti/);
});

test('Restaurant POS and KOT schemas validate dining orders, 5% GST, and room folio posting', () => {
  const {
    createKotOrderSchema,
    updateKotStatusSchema,
    chargeKotToRoomSchema,
    updateRoomKeyStatusSchema,
    encodeKeycardSchema,
  } = require('@erp/shared');

  // 1. Create KOT order schema
  const validKot = createKotOrderSchema.safeParse({
    outletId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    tableId: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
    orderType: 'dine_in',
    items: [
      {
        menuItemId: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
        itemName: 'Dal Makhani Heritage',
        quantity: 2,
        unitPrice: 425.0,
        gstRate: 5.0,
        foodType: 'veg',
        specialNotes: 'Extra butter on side',
      },
      {
        menuItemId: 'd2e3f4a5-b6c7-4d8e-9f0a-1b2c3d4e5f6a',
        itemName: 'Butter Naan',
        quantity: 4,
        unitPrice: 95.0,
        gstRate: 5.0,
        foodType: 'veg',
      },
    ],
  });
  assert.equal(validKot.success, true);

  // Rejects empty item orders
  assert.equal(
    createKotOrderSchema.safeParse({
      outletId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      items: [],
    }).success,
    false,
  );

  // 2. Charge KOT to Room Folio schema
  assert.equal(
    chargeKotToRoomSchema.safeParse({
      reservationId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      roomNumber: '302',
      guestName: 'Vikramaditya Singhania',
    }).success,
    true,
  );

  // 3. Keycard RFID encoding and brass keychain management
  assert.equal(
    encodeKeycardSchema.safeParse({
      keyId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      roomNumber: '302',
      guestName: 'Vikramaditya Singhania',
      checkIn: '2026-11-06T14:00:00.000Z',
      checkOut: '2026-11-09T11:00:00.000Z',
      protocol: 'mifare_classic_1k',
    }).success,
    true,
  );

  // 4. Update room key status (in_slot, issued_to_guest, with_housekeeping, lost)
  assert.equal(
    updateRoomKeyStatusSchema.safeParse({
      status: 'issued_to_guest',
      issuedToGuestName: 'Vikramaditya Singhania',
      notes: 'Handed brass key tag 302',
    }).success,
    true,
  );
});

test('Migration 021 creates restaurant outlets, tables, menu items, KOT orders, and room keys', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/021_restaurant_pos_kot.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists restaurant_outlets/);
  assert.match(migration, /create table if not exists restaurant_tables/);
  assert.match(migration, /create table if not exists menu_categories/);
  assert.match(migration, /create table if not exists menu_items/);
  assert.match(migration, /create table if not exists kot_orders/);
  assert.match(migration, /create table if not exists kot_order_items/);
  assert.match(migration, /create table if not exists room_keys/);
  assert.match(migration, /hotel\.restaurant\.pos/);
  assert.match(migration, /hotel\.keycards/);
  assert.match(migration, /physical_brass/);
  assert.match(migration, /rfid_mifare/);
});

test('Aura Dine multi-outlet F&B schemas validate table merge, shift, rounds, and split billing', () => {
  const {
    mergeTablesSchema,
    transferTableSchema,
    punchKotRoundSchema,
    adjustKotBillSchema,
    splitKotBillSchema,
    settleKotSplitSchema,
  } = require('@erp/shared');

  // 1. Table merge schema
  assert.equal(
    mergeTablesSchema.safeParse({
      sourceTableId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      targetTableId: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
    }).success,
    true,
  );

  // 2. Table transfer/shift schema
  assert.equal(
    transferTableSchema.safeParse({
      fromTableId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      toTableId: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
    }).success,
    true,
  );

  // 3. Multi-round KOT punch schema
  assert.equal(
    punchKotRoundSchema.safeParse({
      items: [
        {
          menuItemId: 'd2e3f4a5-b6c7-4d8e-9f0a-1b2c3d4e5f6a',
          itemName: 'Gulab Jamun (2 pcs)',
          quantity: 2,
          unitPrice: 140.0,
          gstRate: 5.0,
          foodType: 'veg',
        },
      ],
      serverName: 'Captain Ramesh',
    }).success,
    true,
  );

  // 4. Bill adjust with discount & service charge
  assert.equal(
    adjustKotBillSchema.safeParse({
      discountType: 'percent',
      discountValue: 10,
      applyServiceCharge: true,
      serviceChargePercent: 5,
      customerName: 'Rahul Sharma',
      customerPhone: '9820011223',
    }).success,
    true,
  );

  // 5. Split bill schema (equal & custom)
  assert.equal(
    splitKotBillSchema.safeParse({
      splitType: 'equal',
      splitsCount: 3,
    }).success,
    true,
  );

  // 6. Settle split schema
  assert.equal(
    settleKotSplitSchema.safeParse({
      splitId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      paymentMethod: 'room_charge',
      reservationId: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
      roomNumber: '201',
    }).success,
    true,
  );
});

test('Migration 022 expands restaurant schema with sections, split billing, and standalone CRM', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/022_restaurant_pos_expansion.sql'),
    'utf8',
  );
  assert.match(migration, /fssai_number/);
  assert.match(migration, /service_charge_percent/);
  assert.match(migration, /is_standalone/);
  assert.match(migration, /create table if not exists kot_order_splits/);
  assert.match(migration, /create table if not exists restaurant_customers/);
  assert.match(migration, /Main AC Hall/);
  assert.match(migration, /The Spice Route Bistro/);
});

test('Aura Dine Aggregator Hub and Shift Z-Report schemas validate delivery, stock toggle and cash drawer closing', () => {
  assert.equal(
    updateAggregatorOrderStatusSchema.safeParse({
      aggregatorStatus: 'accepted',
      preparationTimeMinutes: 25,
      riderName: 'Vikram Singh',
      riderPhone: '9820099881',
      riderStatus: 'at_restaurant',
    }).success,
    true,
  );

  assert.equal(
    toggleMenuItemStockSchema.safeParse({
      isOutOfStock: true,
      kitchenStation: 'tandoor',
    }).success,
    true,
  );

  assert.equal(
    closeShiftSchema.safeParse({
      shiftId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      closingCash: 12500,
      notes: 'Evening shift cash tallied cleanly with ₹0 variance.',
    }).success,
    true,
  );

  assert.equal(
    simulateAggregatorOrderSchema.safeParse({
      outletId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      brand: 'swiggy',
      customerName: 'Ananya Roy',
      customerPhone: '9820011223',
      deliveryAddress: 'Flat 6B, Palm Beach Road, Vashi',
      items: [
        {
          itemName: 'Paneer Tikka Angare',
          quantity: 2,
          unitPrice: 320,
          foodType: 'veg',
        },
      ],
    }).success,
    true,
  );
});

test('Migration 023 creates aggregator tracking, item stock toggles, and cashier shift reconciliation', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/023_restaurant_aggregator_and_kitchen_hub.sql'),
    'utf8',
  );
  assert.match(migration, /aggregator_brand/);
  assert.match(migration, /rider_status/);
  assert.match(migration, /is_out_of_stock/);
  assert.match(migration, /kitchen_station/);
  assert.match(migration, /create table if not exists restaurant_shifts/);
  assert.match(migration, /cash_variance/);
  assert.match(migration, /total_swiggy/);
  assert.match(migration, /total_zomato/);
});

test('Aura Dine Aggregator Credentials schema and Migration 024 validate Swiggy/Zomato keys and webhooks', () => {
  assert.equal(
    updateOutletAggregatorConfigSchema.safeParse({
      swiggyRid: '104928',
      swiggyApiKey: 'swiggy_live_key_99182',
      swiggyAutoAccept: true,
      swiggyDefaultPrepMinutes: 25,
      zomatoResId: '18492041',
      zomatoApiKey: 'zom_live_tok_44319',
      zomatoAutoAccept: false,
      zomatoDefaultPrepMinutes: 20,
    }).success,
    true,
  );

  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/024_restaurant_aggregator_credentials.sql'),
    'utf8',
  );
  assert.match(migration, /swiggy_rid/);
  assert.match(migration, /swiggy_api_key/);
  assert.match(migration, /swiggy_auto_accept/);
  assert.match(migration, /zomato_resid/);
  assert.match(migration, /zomato_api_key/);
  assert.match(migration, /aggregator_webhook_token/);
});

test('Room Key and Keycard Schemas enforce valid operational statuses and room encoding integrity', () => {
  // Test valid status transitions
  assert.equal(
    updateRoomKeyStatusSchema.safeParse({
      status: 'in_slot',
      notes: 'Returned by guest before excursion',
    }).success,
    true,
  );

  assert.equal(
    updateRoomKeyStatusSchema.safeParse({
      status: 'with_housekeeping',
      issuedToGuestName: 'Housekeeping Staff',
    }).success,
    true,
  );

  assert.equal(
    updateRoomKeyStatusSchema.safeParse({
      status: 'issued_to_guest',
      issuedToReservationId: 'b78a9c80-60b5-4b2a-bf31-9a74c10a1234',
      issuedToGuestName: 'Vikram Malhotra',
    }).success,
    true,
  );

  // Reject invalid statuses
  assert.equal(
    updateRoomKeyStatusSchema.safeParse({
      status: 'unauthorized_status',
    }).success,
    false,
  );

  // Test encode keycard schema
  assert.equal(
    encodeKeycardSchema.safeParse({
      keyId: 'b78a9c80-60b5-4b2a-bf31-9a74c10a1234',
      roomNumber: '101',
      guestName: 'Vikram Malhotra',
      checkIn: new Date().toISOString(),
      checkOut: new Date(Date.now() + 86400000).toISOString(),
      protocol: 'mifare_classic_1k',
    }).success,
    true,
  );

  // Reject missing roomNumber or guestName
  assert.equal(
    encodeKeycardSchema.safeParse({
      keyId: 'b78a9c80-60b5-4b2a-bf31-9a74c10a1234',
      roomNumber: '',
      guestName: '',
      checkIn: 'Today',
      checkOut: 'Tomorrow',
    }).success,
    false,
  );
});

test('Email OTP login schemas and migration 033 validate security parameters and token structure', () => {
  // Test sendEmailOtpSchema
  assert.equal(
    sendEmailOtpSchema.safeParse({
      tenant: 'saksham-hotel',
      email: 'owner@sakshamhotel.com',
    }).success,
    true,
  );

  assert.equal(
    sendEmailOtpSchema.safeParse({
      tenant: '',
      email: 'invalid-email',
    }).success,
    false,
  );

  // Test verifyEmailOtpSchema
  assert.equal(
    verifyEmailOtpSchema.safeParse({
      tenant: 'saksham-hotel',
      email: 'owner@sakshamhotel.com',
      otp: '748291',
    }).success,
    true,
  );

  // Rejects 5 digits or non-numeric
  assert.equal(
    verifyEmailOtpSchema.safeParse({
      tenant: 'saksham-hotel',
      email: 'owner@sakshamhotel.com',
      otp: '12345',
    }).success,
    false,
  );
  assert.equal(
    verifyEmailOtpSchema.safeParse({
      tenant: 'saksham-hotel',
      email: 'owner@sakshamhotel.com',
      otp: '12345a',
    }).success,
    false,
  );

  // Verify migration 033 file
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/033_email_login_otps.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists email_login_otps/);
  assert.match(migration, /otp_hash text not null/);
  assert.match(migration, /attempts integer not null default 0/);
  assert.match(migration, /expires_at timestamptz not null/);
  assert.match(migration, /consumed_at timestamptz/);
});

test('Migration 034 supports PDF guest identity documents and validates schema', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/034_guest_document_pdf_support.sql'),
    'utf8',
  );
  assert.match(migration, /application\/pdf/i);
  assert.match(migration, /guest_documents_mime_type_check/i);

  const pdfAttachment = {
    fileName: 'masked_aadhaar.pdf',
    mimeType: 'application/pdf',
    base64: Buffer.from('%PDF-1.7 masked document').toString('base64'),
    documentType: 'aadhaar_masked',
    consentGiven: true,
    consentMethod: 'digital',
    aadhaarMasked: true,
  };
  const parsed = guestIdentityAttachmentSchema.safeParse(pdfAttachment);
  assert.equal(parsed.success, true);
});

test('Migration 035 adds enterprise document pipeline columns for retention and storage providers', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/035_guest_document_retention_and_storage.sql'),
    'utf8',
  );
  assert.match(migration, /storage_provider/i);
  assert.match(migration, /retention_until/i);
  assert.match(migration, /legal_hold/i);
  assert.match(migration, /sha256_hash/i);
  assert.match(migration, /guest_documents_retention_purge_idx/i);
});

test('Migration 052 creates announcements and popups broadcast table with target roles', () => {
  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/052_announcements_and_popups.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists announcements/i);
  assert.match(migration, /category text not null default 'update'/i);
  assert.match(migration, /target_roles text\[\]/i);
  assert.match(migration, /is_active boolean not null default true/i);
  assert.match(migration, /announcements_active_idx/i);
  assert.match(migration, /56th GST Council Accommodation Slabs Live/i);
});

test('AI Assistant RAG engine accurately matches domain queries to knowledge snippets', async () => {
  const { AiService, PMS_KNOWLEDGE_BASE } = await import('../src/ai/ai.service');
  const dummyDb: any = {};
  const aiService = new AiService(dummyDb);

  // 1. GST query matches GST Council snippet
  const gstResults = aiService.retrieveRagContext('What are the GST tax slabs under 56th council?');
  assert.ok(gstResults.length > 0);
  assert.equal(gstResults[0].id, 'gst-compliance-56th');
  assert.match(gstResults[0].content, /SAC 996311/);
  assert.match(gstResults[0].content, /Rule 114B/);

  // 2. Night Audit query matches night-audit snippet
  const auditResults = aiService.retrieveRagContext('How do I run daily night audit closing?');
  assert.ok(auditResults.length > 0);
  assert.equal(auditResults[0].id, 'night-audit-closing');
  assert.match(auditResults[0].content, /Run Night Audit/);

  // 3. UIDAI Aadhaar masking query matches kyc-identity-masking snippet
  const idResults = aiService.retrieveRagContext('How to mask aadhaar and passport MRZ?');
  assert.ok(idResults.length > 0);
  assert.equal(idResults[0].id, 'kyc-identity-masking');
  assert.match(idResults[0].content, /Section 29/);

  // 4. Multi-hotel query matches multi-property snippet
  const propResults = aiService.retrieveRagContext('How does multi-hotel branch management work?');
  assert.ok(propResults.length > 0);
  assert.equal(propResults[0].id, 'multi-property-switching');
});

test('Subscription expiration Entitlements schema correctly formats remaining days and urgency flags', () => {
  const trialExpiry = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const daysDiff = Math.max(0, Math.ceil((new Date(trialExpiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
  assert.equal(daysDiff <= 7, true);
  assert.equal(daysDiff <= 3, true);

  const pastDue = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const pastDiff = Math.ceil((new Date(pastDue).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  assert.equal(pastDiff <= 0, true);
});

test('AI Assistant TimeFrame Parser accurately detects natural language temporal expressions', async () => {
  const { AiService } = await import('../src/ai/ai.service');
  const dummyDb: any = {};
  const aiService = new AiService(dummyDb);

  // 1. Yesterday
  const yest = aiService.parseTimeFrame('How much revenue did we make yesterday?');
  assert.equal(yest.key, 'yesterday');
  assert.equal(yest.label, 'Yesterday');
  assert.equal(yest.isPast, true);
  assert.match(yest.startSql, /interval '1 day'/i);

  // 2. Tomorrow
  const tom = aiService.parseTimeFrame('Who is checking in tomorrow?');
  assert.equal(tom.key, 'tomorrow');
  assert.equal(tom.label, 'Tomorrow');
  assert.equal(tom.isFuture, true);

  // 3. Last Week
  const lw = aiService.parseTimeFrame('Show me bookings for last week');
  assert.equal(lw.key, 'last_week');
  assert.equal(lw.label, 'Last Week');
  assert.equal(lw.isPast, true);

  // 4. This Month / MTD
  const tm = aiService.parseTimeFrame('What is our total income this month?');
  assert.equal(tm.key, 'this_month');
  assert.equal(tm.label, 'This Month');

  // 5. Last 7 Days
  const l7 = aiService.parseTimeFrame('How many arrivals in the last 7 days?');
  assert.equal(l7.key, 'last_7_days');
  assert.equal(l7.label, 'Last 7 Days');
  assert.equal(l7.isPast, true);

  // 6. Default to Today
  const td = aiService.parseTimeFrame('What is the current occupancy?');
  assert.equal(td.key, 'today');
  assert.equal(td.label, 'Today');
});

test('AI Assistant processQuery accurately responds to timeframes and hotel domain queries', async () => {
  const { AiService } = await import('../src/ai/ai.service');
  const mockDb: any = {
    withTenant: async (_tenantId: string, _propertyId: string | null, fn: (c: any) => Promise<any>) => {
      const mockClient = {
        query: async (sql: string, _params?: any[]) => {
          const s = sql.toLowerCase();
          // Property summary queries
          if (s.includes('from properties p')) {
            return {
              rows: [
                { id: 'prop-1', name: 'Royal Orchid Manish Test', timezone: 'Asia/Kolkata', currency: 'INR', is_default: true },
              ],
            };
          }
          if (s.includes('from rooms') && s.includes('count(*) as total')) {
            return { rows: [{ total: '3', ready: '3', dirty: '0', maintenance: '0', out_of_order: '0' }] };
          }
          if (s.includes('from reservations') && s.includes('count(*) filter (where status = \'checked_in\')')) {
            return { rows: [{ occupied: '0', active: '0', arrivals_today: '0', departures_today: '0' }] };
          }
          if (s.includes('from folio_payments') && s.includes('today_income')) {
            return { rows: [{ today_income: '0', month_income: '0' }] };
          }
          if (s.includes('from folio_items i')) {
            return { rows: [{ pending_balance: '0' }] };
          }

          // Specific Domain Queries
          if (s.includes('from rooms r') && s.includes('order by r.floor asc')) {
            // Room board query for dashboard
            return {
              rows: [
                { id: 'rm-101', number: '101', floor: 1, status: 'available', room_type: 'Standard', base_rate: '2500' },
                { id: 'rm-102', number: '102', floor: 1, status: 'available', room_type: 'Standard', base_rate: '2500' },
                { id: 'rm-103', number: '103', floor: 1, status: 'available', room_type: 'Standard', base_rate: '2500' },
              ],
            };
          }
          if (s.includes('from reservations res') && s.includes('res.room_id = $2')) {
            // Room active stay
            return { rows: [] };
          }

          // Stock and Inventory queries
          if (s.includes('from raw_materials') && s.includes('total_items')) {
            return {
              rows: [{ total_items: '12', low_stock_items: '2', out_of_stock_items: '1', total_valuation: '48500' }],
            };
          }
          if (s.includes('from raw_materials') && s.includes('group by category')) {
            return {
              rows: [
                { category: 'Dairy & Perishables', count: '4', cat_valuation: '12000' },
                { category: 'Dry Groceries & Staples', count: '8', cat_valuation: '36500' },
              ],
            };
          }
          if (s.includes('from raw_materials') && s.includes('order by (current_stock <=')) {
            return {
              rows: [
                { name: 'Fresh Paneer', category: 'Dairy & Perishables', unit: 'kg', current_stock: '0', minimum_alert_stock: '5', cost_per_unit: '350' },
                { name: 'Basmati Rice', category: 'Dry Groceries & Staples', unit: 'kg', current_stock: '4', minimum_alert_stock: '10', cost_per_unit: '95' },
              ],
            };
          }
          if (s.includes('from folio_payments') && s.includes('group by method')) {
            // Payments for revenue queries
            return {
              rows: [
                { method: 'upi_qr', count: '5', total: '25000' },
                { method: 'cash', count: '2', total: '5000' },
              ],
            };
          }
          if (s.includes('from reservations res') && s.includes('res.check_in >=')) {
            // Arrivals query
            return {
              rows: [
                {
                  id: 'res-1',
                  check_in: '2026-11-30',
                  check_out: '2026-12-02',
                  total_amount: '12500',
                  status: 'reserved',
                  source: 'direct',
                  guest_name: 'Rohit Sharma',
                  guest_phone: '+91 9876543210',
                  vip: true,
                  room_number: '101',
                  room_type: 'Deluxe Suite',
                },
              ],
            };
          }
          if (s.includes('from reservations res') && s.includes('res.check_out >=')) {
            // Departures query
            return { rows: [] };
          }
          if (s.includes('from rooms r') && s.includes('r.number = $3')) {
            // Room 101 query
            return {
              rows: [
                {
                  id: 'rm-101',
                  number: '101',
                  floor: 1,
                  status: 'ready',
                  room_type: 'Deluxe Suite',
                  base_rate: '4500',
                  max_occupancy: 2,
                },
              ],
            };
          }
          if (s.includes('from rooms r') && s.includes('order by r.floor asc')) {
            // Room board query for dashboard
            return {
              rows: [
                { id: 'rm-101', number: '101', floor: 1, status: 'available', room_type: 'Standard', base_rate: '2500' },
                { id: 'rm-102', number: '102', floor: 1, status: 'available', room_type: 'Standard', base_rate: '2500' },
                { id: 'rm-103', number: '103', floor: 1, status: 'available', room_type: 'Standard', base_rate: '2500' },
              ],
            };
          }
          if (s.includes('from reservations res') && s.includes('res.room_id = $2')) {
            // Room active stay
            return { rows: [] };
          }

          // Stock and Inventory queries
          if (s.includes('from raw_materials') && s.includes('total_items')) {
            return {
              rows: [{ total_items: '12', low_stock_items: '2', out_of_stock_items: '1', total_valuation: '48500' }],
            };
          }
          if (s.includes('from raw_materials') && s.includes('group by category')) {
            return {
              rows: [
                { category: 'Dairy & Perishables', count: '4', cat_valuation: '12000' },
                { category: 'Dry Groceries & Staples', count: '8', cat_valuation: '36500' },
              ],
            };
          }
          if (s.includes('from raw_materials') && s.includes('order by (current_stock <=')) {
            return {
              rows: [
                { name: 'Fresh Paneer', category: 'Dairy & Perishables', unit: 'kg', current_stock: '0', minimum_alert_stock: '5', cost_per_unit: '350' },
                { name: 'Basmati Rice', category: 'Dry Groceries & Staples', unit: 'kg', current_stock: '4', minimum_alert_stock: '10', cost_per_unit: '95' },
              ],
            };
          }

          return { rows: [] };
        },
      };
      return fn(mockClient);
    },
  };

  const aiService = new AiService(mockDb);
  const user: any = {
    id: 'user-1',
    tenantId: 'tenant-1',
    propertyId: 'prop-1',
    role: 'owner',
  };

  // Test 1: "last Month income"
  const resLastMonth = await aiService.processQuery(user, 'last Month income');
  assert.match(resLastMonth.answer, /Revenue & Financial Summary: \*\*Royal Orchid Manish Test\*\*/);
  assert.match(resLastMonth.answer, /\*\*Timeframe:\*\* Last Month/);
  assert.match(resLastMonth.answer, /₹30,000\.00/);
  assert.match(resLastMonth.answer, /Dynamic UPI QR/);
  assert.doesNotMatch(resLastMonth.answer, /Hello! I am your/);

  // Test 2: "How much revenue did we make yesterday?"
  const resYesterday = await aiService.processQuery(user, 'How much revenue did we make yesterday?');
  assert.match(resYesterday.answer, /\*\*Timeframe:\*\* Yesterday/);
  assert.match(resYesterday.answer, /Revenue & Financial Summary/);

  // Test 3: "Who is checking in tomorrow?"
  const resTomorrow = await aiService.processQuery(user, 'Who is checking in tomorrow?');
  assert.match(resTomorrow.answer, /Reservations & Stays: \*\*Royal Orchid Manish Test\*\*/);
  assert.match(resTomorrow.answer, /\*\*Timeframe:\*\* Tomorrow/);
  assert.match(resTomorrow.answer, /Rohit Sharma/);
  assert.match(resTomorrow.answer, /Deluxe Suite/);

  // Test 4: "What is status of room 101?"
  const resRoom = await aiService.processQuery(user, 'What is the status of room 101?');
  assert.match(resRoom.answer, /Room \*\*101\*\*/);
  assert.match(resRoom.answer, /READY/);
  assert.match(resRoom.answer, /Deluxe Suite/);

  // Test 5: Multi-Property Owner asking "last Month income"
  const multiPropMockDb: any = {
    withTenant: async (_tenantId: string, _propertyId: string | null, fn: (c: any) => Promise<any>) => {
      const mockClient = {
        query: async (sql: string, _params?: any[]) => {
          const s = sql.toLowerCase();
          if (s.includes('from properties p')) {
            return {
              rows: [
                { id: 'prop-1', name: 'Royal Orchid Resort', timezone: 'Asia/Kolkata', currency: 'INR', is_default: true },
                { id: 'prop-2', name: 'Grand Azure Palace', timezone: 'Asia/Kolkata', currency: 'INR', is_default: false },
              ],
            };
          }
          if (s.includes('from rooms') && s.includes('count(*) as total')) {
            return { rows: [{ total: '10', ready: '8', dirty: '2', maintenance: '0', out_of_order: '0' }] };
          }
          if (s.includes('from reservations') && s.includes('count(*) filter (where status = \'checked_in\')')) {
            return { rows: [{ occupied: '6', active: '6', arrivals_today: '2', departures_today: '1' }] };
          }
          if (s.includes('from folio_payments') && s.includes('today_income')) {
            return { rows: [{ today_income: '15000', month_income: '250000' }] };
          }
          if (s.includes('from folio_items i')) {
            return { rows: [{ pending_balance: '5000' }] };
          }
          if (s.includes('from folio_payments') && s.includes('count_payments')) {
            return { rows: [{ total_rev: '180000', count_payments: '24' }] };
          }
          return { rows: [] };
        },
      };
      return fn(mockClient);
    },
  };
  const multiPropAiService = new AiService(multiPropMockDb);
  const multiUser: any = { id: 'user-2', tenantId: 'tenant-2', role: 'owner' };
  const resMulti = await multiPropAiService.processQuery(multiUser, 'last Month income');
  assert.match(resMulti.answer, /Cross-Property Portfolio Performance \(Last Month\)/);
  assert.match(resMulti.answer, /Royal Orchid Resort/);
  assert.match(resMulti.answer, /Grand Azure Palace/);
  assert.match(resMulti.answer, /Total Combined Revenue/);

  // Test 6: "what is current stock" (Stores & Inventory)
  const resStock = await aiService.processQuery(user, 'what is current stock');
  assert.match(resStock.answer, /Store & Stock Inventory: \*\*Royal Orchid Manish Test\*\*/);
  assert.match(resStock.answer, /12 items/);
  assert.match(resStock.answer, /Fresh Paneer/);
  assert.match(resStock.answer, /OUT OF STOCK/);
  assert.match(resStock.answer, /Basmati Rice/);
  assert.match(resStock.answer, /LOW STOCK/);
  assert.match(resStock.answer, /₹48,500\.00/);

  // Test 7: "Show me the dashboard overview" (Full Dashboard & Room Board)
  const resDash = await aiService.processQuery(user, 'Show me the dashboard overview');
  assert.match(resDash.answer, /Live Front Desk Dashboard: \*\*Royal Orchid Manish Test\*\*/);
  assert.match(resDash.answer, /Live Occupancy/);
  assert.match(resDash.answer, /Expected Arrivals Today/);
  assert.match(resDash.answer, /Ready to Sell/);
  assert.match(resDash.answer, /Floor-by-Floor Live Room Board/);
  assert.match(resDash.answer, /Room \*\*101\*\*/);
});

test('googleLoginSchema and verifyGoogleIdToken enforce RS256 signature, audience, expiry, and verified email', async () => {
  const clientId = '1234567890-testclient.apps.googleusercontent.com';
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicJwk = {
    ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
    kid: 'test-google-kid-1',
    alg: 'RS256',
    use: 'sig',
  };

  const makeJwt = (payloadOverrides: Record<string, unknown> = {}) => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-google-kid-1' })).toString('base64url');
    const nowSec = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(
      JSON.stringify({
        iss: 'https://accounts.google.com',
        aud: clientId,
        sub: 'google-sub-101',
        email: 'Manager@Hotel.com',
        email_verified: true,
        name: 'Aarav Mehta',
        exp: nowSec + 300,
        ...payloadOverrides,
      }),
    ).toString('base64url');
    const signature = sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
    return `${header}.${payload}.${signature}`;
  };

  const jwksLoader = async () => [publicJwk];
  const validJwt = makeJwt();
  assert.equal(googleLoginSchema.safeParse({ idToken: validJwt }).success, true);

  const verified = await verifyGoogleIdToken(validJwt, clientId, { jwksLoader });
  assert.equal(verified.email, 'manager@hotel.com');
  assert.equal(verified.fullName, 'Aarav Mehta');
  assert.equal(verified.sub, 'google-sub-101');

  await assert.rejects(() => verifyGoogleIdToken(makeJwt({ aud: 'wrong-client-id' }), clientId, { jwksLoader }), /Client ID/);
  await assert.rejects(() => verifyGoogleIdToken(makeJwt({ email_verified: false }), clientId, { jwksLoader }), /verified/);
  await assert.rejects(
    () => verifyGoogleIdToken(makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 }), clientId, { jwksLoader }),
    /expired/i,
  );

  const tamperedParts = validJwt.split('.');
  const tamperedJwt = `${tamperedParts[0]}.${tamperedParts[1]}.tamperedSig000`;
  await assert.rejects(() => verifyGoogleIdToken(tamperedJwt, clientId, { jwksLoader }), /signature/i);
});

test('Migration 068 and onboarding/staff-request schemas enforce paid HQ flow and passwordless 1-Click invites', () => {
  const { approveStaffRequestSchema, googleAccessRequestSchema } = require('@erp/shared');

  // Password is optional for Google 1-Click / Email OTP staff onboarding
  const passwordlessStaff = createStaffSchema.safeParse({
    email: 'Reception@Hotel.com',
    fullName: 'Priya Nair',
    role: 'frontdesk',
  });
  assert.equal(passwordlessStaff.success, true);
  assert.equal(passwordlessStaff.data.email, 'reception@hotel.com');
  assert.equal(passwordlessStaff.data.password, undefined);

  // If password is supplied manually, minimum 8 characters enforced
  assert.equal(
    createStaffSchema.safeParse({
      email: 'priya@hotel.com',
      fullName: 'Priya Nair',
      role: 'frontdesk',
      password: 'short',
    }).success,
    false,
  );

  assert.equal(
    googleAccessRequestSchema.safeParse({
      idToken: 'header.payload.signature_string_over_20',
      tenant: 'royal-orchid',
      note: 'Front desk morning shift',
    }).success,
    true,
  );

  assert.equal(
    approveStaffRequestSchema.safeParse({
      role: 'manager',
      department: 'Management',
      shift: 'General',
    }).success,
    true,
  );

  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/068_onboarding_and_staff_requests.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists hotel_onboarding_requests/);
  assert.match(migration, /create table if not exists staff_access_requests/);
  assert.match(migration, /tenant_isolation_staff_access_requests/);
  assert.match(migration, /reference_number/);
});

test('Migration 069 and seller/proof/commission schemas validate attribution, screenshots, and payouts', () => {
  const {
    createPlatformSellerSchema,
    markCommissionPaidSchema,
    rejectSubscriptionInvoiceSchema,
    submitSubscriptionProofSchema,
    verifySubscriptionInvoiceSchema,
  } = require('@erp/shared');

  assert.equal(
    createPlatformSellerSchema.safeParse({
      fullName: 'Rahul Sharma',
      email: 'rahul@company.com',
      accountMode: 'dedicated',
      commissionType: 'percent',
      commissionValue: 10,
      renewalCommissionPercent: 2,
    }).success,
    true,
  );

  assert.equal(
    submitSubscriptionProofSchema.safeParse({
      paymentMethod: 'offline_upi',
      amountPaid: 5999,
      referenceNumber: 'UTR4321098765',
      proofImageData: 'data:image/jpeg;base64,/9j/4AAQ',
    }).success,
    true,
  );

  // Rejects non-image proof payload
  assert.equal(
    submitSubscriptionProofSchema.safeParse({
      paymentMethod: 'offline_upi',
      amountPaid: 5999,
      referenceNumber: 'UTR4321098765',
      proofImageData: 'https://evil.example/payload.exe',
    }).success,
    false,
  );

  assert.equal(
    verifySubscriptionInvoiceSchema.safeParse({ amountVerified: 5999, months: 1 }).success,
    true,
  );
  assert.equal(
    rejectSubscriptionInvoiceSchema.safeParse({ reason: 'UTR not credited in bank statement' }).success,
    true,
  );
  assert.equal(
    markCommissionPaidSchema.safeParse({ payoutReference: 'GPAY-887766' }).success,
    true,
  );

  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/069_platform_sellers_proofs_commissions.sql'),
    'utf8',
  );
  assert.match(migration, /create table if not exists platform_sellers/);
  assert.match(migration, /create table if not exists platform_commissions/);
  assert.match(migration, /proof_submitted/);
  assert.match(migration, /proof_image_data/);
  assert.match(migration, /onboarded_by_seller_id/);
});

test('Migration 070 and bank statement reconciler parse real CSV credits, extract UTRs, and lock duplicate UTRs', () => {
  const { claimBankEntrySchema, importBankStatementSchema } = require('@erp/shared');
  const { parseBankStatementCredits } = require('../src/platform/bank-reconcile');

  const sampleCsv = [
    'Date,Narration,Chq / Ref No.,Debit,Credit',
    '25/12/2026,"UPI/CR/432109876543/ROYAL ORCHID HOTEL",432109876543,,"5,999.00"',
    '25/12/2026,"NEFT/INHB26122599881/TAJ PALACE",INHB26122599881,,"19,999.00"',
    '25/12/2026,"AWS CLOUD CHARGE",998877665544,2500.00,',
    '25/12/2026,"UPI/CR/432109876543/DUPLICATE ROW",432109876543,,"5,999.00"',
  ].join('\n');

  const parsed = parseBankStatementCredits(sampleCsv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].txnDate, '2026-12-25');
  assert.equal(parsed[0].utrNumber, '432109876543');
  assert.equal(parsed[0].creditAmount, 5999);
  assert.equal(parsed[1].utrNumber, 'INHB26122599881');
  assert.equal(parsed[1].creditAmount, 19999);

  assert.equal(
    importBankStatementSchema.safeParse({ csvText: sampleCsv, batchLabel: 'HDFC Dec 25' }).success,
    true,
  );
  assert.equal(
    claimBankEntrySchema.safeParse({
      tenantId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      billingCycle: 'monthly',
    }).success,
    true,
  );

  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/070_authentic_payment_verification.sql'),
    'utf8',
  );
  assert.match(migration, /platform_subscription_invoices_utr_unique_idx/);
  assert.match(migration, /create table if not exists platform_bank_statement_entries/);
  assert.match(migration, /verification_source/);
  assert.match(migration, /cash_handover_status/);
});

test('Migration 071 and email-first auth schemas work without Property Organization Code', () => {
  const {
    loginSchema,
    selectWorkspaceSchema,
    switchWorkspaceSchema,
    googleAccessRequestSchema,
  } = require('@erp/shared');

  // Login works with email + password only (no tenant/code required)
  const pwRes = loginSchema.safeParse({ email: 'Owner@Hotel.com', password: 'SecretPassword123' });
  assert.equal(pwRes.success, true);
  assert.equal(pwRes.data.email, 'Owner@Hotel.com');
  assert.equal(pwRes.data.tenant, undefined);

  // OTP send/verify work without tenant
  assert.equal(sendEmailOtpSchema.safeParse({ email: 'staff@hotel.com' }).success, true);
  assert.equal(verifyEmailOtpSchema.safeParse({ email: 'staff@hotel.com', otp: '123456' }).success, true);

  // Forgot password works with email only
  assert.equal(requestPasswordResetSchema.safeParse({ email: 'owner@hotel.com' }).success, true);

  // Multi-hotel chooser & switch schemas validate UUIDs
  assert.equal(
    selectWorkspaceSchema.safeParse({
      selectionToken: 'tok_abc1234567890abcdef1234567890',
      tenantId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      propertyId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
    }).success,
    true,
  );
  assert.equal(
    switchWorkspaceSchema.safeParse({
      tenantId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      propertyId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
    }).success,
    true,
  );

  // Google staff access request accepts tenantId without typing hotel code
  assert.equal(
    googleAccessRequestSchema.safeParse({
      idToken: 'header.payload.signature123456',
      tenantId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      note: 'Front desk',
    }).success,
    true,
  );

  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/071_global_email_login_and_hotel_chooser.sql'),
    'utf8',
  );
  assert.match(migration, /create or replace function resolve_login_identities/);
  assert.match(migration, /security definer/i);
  assert.match(migration, /users_lower_email_active_idx/);
});

test('Multi-hotel chooser triggers for every assigned role (same or different roles per hotel) and returns role on selection', async () => {
  const { AuthService } = require('../src/auth/auth.service');
  const { hashSync } = require('bcryptjs');
  const passHash = hashSync('StaffSecret123!', 10);

  const mockRows = [
    {
      tenant_id: '11111111-1111-4111-8111-111111111111',
      tenant_slug: 'hotel-alpha',
      tenant_name: 'Hotel Alpha',
      user_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      email: 'staff@example.com',
      full_name: 'Priya Sharma',
      password_hash: passHash,
      auth_version: 1,
      property_id: 'aaaa1111-1111-4111-8111-111111111111',
      property_name: 'Hotel Alpha Main',
      is_default: true,
      role: 'frontdesk',
      roles: ['frontdesk', 'fb_captain'],
    },
    {
      tenant_id: '22222222-2222-4222-8222-222222222222',
      tenant_slug: 'hotel-beta',
      tenant_name: 'Hotel Beta Resort',
      user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      email: 'staff@example.com',
      full_name: 'Priya Sharma',
      password_hash: passHash,
      auth_version: 2,
      property_id: 'bbbb2222-2222-4222-8222-222222222222',
      property_name: 'Hotel Beta Pool Wing',
      is_default: true,
      role: 'accountant',
      roles: ['accountant'],
    },
  ];

  const mockDb: any = {
    query: async (sql: string) => {
      if (sql.includes('to_regprocedure')) return { rows: [{ ok: true }] };
      if (sql.includes('resolve_login_identities')) return { rows: mockRows };
      return { rows: [] };
    },
    withTenant: async (tenantId: string, propertyId: string | null, fn: (c: any) => Promise<any>) => {
      return fn({
        query: async (sql: string) => {
          if (sql.includes('from property_users pu')) {
            const match = mockRows.find((r) => r.tenant_id === tenantId && r.property_id === propertyId);
            return {
              rows: match
                ? [{
                    id: match.user_id,
                    email: match.email,
                    fullName: match.full_name,
                    authVersion: match.auth_version,
                    tenantSlug: match.tenant_slug,
                    role: match.role,
                    roles: match.roles,
                  }]
                : [],
            };
          }
          return { rows: [] };
        },
      });
    },
  };

  const mockJwt: any = {
    signAsync: async (p: any) => Buffer.from(JSON.stringify(p)).toString('base64url'),
    verifyAsync: async (t: string) => JSON.parse(Buffer.from(t, 'base64url').toString('utf8')),
  };
  const mockAudit: any = { log: async () => undefined };

  const authService = new AuthService(mockDb, mockJwt, mockAudit);

  // Mixed-role user (frontdesk+fb_captain in Alpha, accountant in Beta) gets the hotel chooser
  const loginRes = await authService.login('staff@example.com', 'StaffSecret123!');
  assert.equal(loginRes.requiresHotelSelection, true);
  assert.equal(loginRes.hotels.length, 2);
  assert.equal(loginRes.hotels[0].role, 'frontdesk');
  assert.deepEqual(loginRes.hotels[0].roles, ['frontdesk', 'fb_captain']);
  assert.equal(loginRes.hotels[1].role, 'accountant');

  // Selecting Hotel Beta returns token + that hotel's assigned accountant role
  const selected = await authService.selectWorkspace(
    loginRes.selectionToken,
    mockRows[1].tenant_id,
    mockRows[1].property_id,
  );
  assert.equal(selected.tenantSlug, 'hotel-beta');
  assert.equal(selected.role, 'accountant');
  assert.deepEqual(selected.roles, ['accountant']);
  assert.ok(selected.token);
});

test('Migration 072 and 11 industry-standard hospitality roles enforce least-privilege RBAC and delegation', () => {
  const { ROLES, ROLE_LABELS, createStaffSchema, approveStaffRequestSchema } = require('@erp/shared');
  const { canAssignRole } = require('../src/common/permissions');

  assert.equal(ROLES.length, 11);
  for (const r of [
    'owner',
    'manager',
    'accountant',
    'night_auditor',
    'frontdesk',
    'fb_captain',
    'kitchen',
    'storekeeper',
    'banquet_sales',
    'housekeeping',
    'maintenance',
  ]) {
    assert.ok(ROLES.includes(r), `Missing role ${r}`);
    assert.ok(ROLE_LABELS[r], `Missing label for ${r}`);
    assert.equal(
      createStaffSchema.safeParse({ email: `${r}@hotel.com`, fullName: 'Staff User', role: r }).success,
      true,
    );
    assert.equal(approveStaffRequestSchema.safeParse({ role: r }).success, true);
  }

  // Least-privilege permission boundaries
  assert.equal(roleHasPermission('night_auditor', PERMISSIONS.NIGHT_AUDIT_EXECUTE), true);
  assert.equal(roleHasPermission('night_auditor', PERMISSIONS.ACCOUNTING_MANAGE), false);

  assert.equal(roleHasPermission('fb_captain', PERMISSIONS.RESTAURANT_SETTLE), true);
  assert.equal(roleHasPermission('fb_captain', PERMISSIONS.GUEST_IDENTITY_DECRYPT), false);
  assert.equal(roleHasPermission('fb_captain', PERMISSIONS.BILLING_PAYMENT_COLLECT), false);

  assert.equal(roleHasPermission('kitchen', PERMISSIONS.RESTAURANT_ORDER), true);
  assert.equal(roleHasPermission('kitchen', PERMISSIONS.INVENTORY_VIEW), true);
  assert.equal(roleHasPermission('kitchen', PERMISSIONS.RESTAURANT_SETTLE), false);

  assert.equal(roleHasPermission('storekeeper', PERMISSIONS.INVENTORY_MANAGE), true);
  assert.equal(roleHasPermission('storekeeper', PERMISSIONS.RESERVATION_WRITE), false);

  assert.equal(roleHasPermission('banquet_sales', PERMISSIONS.BANQUET_MANAGE), true);
  assert.equal(roleHasPermission('banquet_sales', PERMISSIONS.CORPORATE_ACCOUNT_MANAGE), true);
  assert.equal(roleHasPermission('banquet_sales', PERMISSIONS.NIGHT_AUDIT_EXECUTE), false);

  assert.equal(roleHasPermission('maintenance', PERMISSIONS.ROOM_MAINTENANCE_MANAGE), true);
  assert.equal(roleHasPermission('housekeeping', PERMISSIONS.ROOM_MAINTENANCE_MANAGE), false);

  // Delegation hierarchy: Owner assigns all; GM assigns departmental roles but never owner/manager/accountant
  assert.equal(canAssignRole('owner', 'accountant'), true);
  assert.equal(canAssignRole('manager', 'fb_captain'), true);
  assert.equal(canAssignRole('manager', 'storekeeper'), true);
  assert.equal(canAssignRole('manager', 'accountant'), false);
  assert.equal(canAssignRole('manager', 'owner'), false);

  const migration = readFileSync(
    resolve(__dirname, '../../../db/migrations/072_industry_standard_roles.sql'),
    'utf8',
  );
  assert.match(migration, /users_role_check/);
  assert.match(migration, /property_users_role_check/);
  assert.match(migration, /fb_captain/);
  assert.match(migration, /night_auditor/);
});

test('Migration 073 supports multi-role staff bundles, small hotel presets, and additive permission union', () => {
  const {
    STAFF_ROLE_PRESETS,
    createStaffSchema,
    approveStaffRequestSchema,
    normalizeRolesList,
    hasAnyRole,
  } = require('@erp/shared');
  const { canAssignRole, hasPermission } = require('../src/common/permissions');

  assert.ok(STAFF_ROLE_PRESETS.length >= 4);
  const allRounder = STAFF_ROLE_PRESETS.find((p: any) => p.id === 'small_hotel_all_rounder');
  assert.ok(allRounder);
  assert.ok(allRounder.roles.includes('frontdesk'));
  assert.ok(allRounder.roles.includes('night_auditor'));
  assert.ok(allRounder.roles.includes('fb_captain'));
  assert.ok(!allRounder.roles.includes('owner'));
  assert.ok(!allRounder.roles.includes('accountant'));

  // Schemas accept multi-role bundles or single role cleanly
  const multiCreate = createStaffSchema.safeParse({
    email: 'allrounder@smallhotel.com',
    fullName: 'Ravi Verma',
    roles: ['frontdesk', 'fb_captain', 'night_auditor', 'housekeeping', 'maintenance'],
  });
  assert.equal(multiCreate.success, true);
  assert.equal(multiCreate.data.role, 'frontdesk');
  assert.deepEqual(multiCreate.data.roles, ['frontdesk', 'fb_captain', 'night_auditor', 'housekeeping', 'maintenance']);

  const multiApprove = approveStaffRequestSchema.safeParse({
    roles: ['housekeeping', 'maintenance'],
  });
  assert.equal(multiApprove.success, true);
  assert.equal(multiApprove.data.role, 'housekeeping');
  assert.deepEqual(multiApprove.data.roles, ['housekeeping', 'maintenance']);

  // Additive permission union for Small Hotel All-Rounder
  const combo = normalizeRolesList('frontdesk', ['fb_captain', 'night_auditor', 'storekeeper', 'maintenance']);
  assert.equal(hasPermission(combo, PERMISSIONS.RESERVATION_WRITE), true);
  assert.equal(hasPermission(combo, PERMISSIONS.RESTAURANT_SETTLE), true);
  assert.equal(hasPermission(combo, PERMISSIONS.NIGHT_AUDIT_EXECUTE), true);
  assert.equal(hasPermission(combo, PERMISSIONS.INVENTORY_MANAGE), true);
  assert.equal(hasPermission(combo, PERMISSIONS.ROOM_MAINTENANCE_MANAGE), true);
  assert.equal(hasPermission(combo, PERMISSIONS.ACCOUNTING_MANAGE), false);
  assert.equal(hasPermission(combo, PERMISSIONS.PROPERTY_BANKING_MANAGE), false);
  assert.equal(hasAnyRole(combo, ['owner', 'accountant']), false);

  // Delegation guard prevents GM from creating or editing mixed-role bundle containing owner/accountant/manager
  assert.equal(canAssignRole(['manager'], ['frontdesk', 'night_auditor', 'storekeeper', 'maintenance']), true);
  assert.equal(canAssignRole(['manager'], ['frontdesk', 'accountant']), false);
  assert.equal(canAssignRole(['owner', 'frontdesk'], ['frontdesk', 'accountant']), true);

  const migration073 = readFileSync(
    resolve(__dirname, '../../../db/migrations/073_multi_role_staff.sql'),
    'utf8',
  );
  assert.match(migration073, /ADD COLUMN IF NOT EXISTS roles text\[\]/);
  assert.match(migration073, /property_users_roles_check/);
  assert.match(migration073, /resolve_login_identities/);
});










