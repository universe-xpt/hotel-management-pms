'use client';

import { COUNTRIES, findCountry, type CountryInfo } from './countries';

/**
 * Production-ready field validation helpers for all PMS forms and interactive inputs.
 * Aligned with @erp/shared Zod schemas (Indian GST/PAN/FSSAI/Sec 269ST + global KYC).
 */

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const FSSAI_REGEX = /^\d{14}$/;
export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_24_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const OTP_REGEX = /^\d{6}$/;
export const AADHAAR_LAST4_REGEX = /^\d{4}$/;
export const SAC_CODE_REGEX = /^\d{4,6}$/;
export const CODE_REGEX = /^[A-Za-z0-9._-]{2,32}$/;

const COUNTRIES_BY_DIAL_DESC: CountryInfo[] = [...COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

function formatCountryPhoneError(country: CountryInfo): string {
  const lenText =
    country.phoneMin === country.phoneMax
      ? `${country.phoneMin} digits`
      : `${country.phoneMin}–${country.phoneMax} digits`;
  const exampleText = country.phoneExample ? ` (e.g. ${country.phoneExample})` : '';
  if (country.code === 'IN') {
    return `India (+91) mobile number must be 10 digits starting with 6–9${exampleText}.`;
  }
  return `${country.name} (${country.dialCode}) phone number must be ${lenText}${exampleText}.`;
}

export function validateEmail(value: string, required = false): string | null {
  const v = value.trim();
  if (!v) return required ? 'Work or guest email address is required.' : null;
  if (v.length > 200) return 'Email address cannot exceed 200 characters.';
  if (!EMAIL_REGEX.test(v)) return 'Enter a valid email address (e.g. name@hotel.com).';
  return null;
}

export function validatePhone(
  value: string,
  required = false,
  countryCode?: string,
): string | null {
  const v = value.trim();
  if (!v) return required ? 'Phone number is required.' : null;
  if (!/^\+?[0-9 ()-]+$/.test(v)) {
    return 'Phone number may only contain digits, spaces, +, -, and parentheses.';
  }

  let matchedCountry: CountryInfo | undefined = countryCode
    ? COUNTRIES.find((item) => item.code.toUpperCase() === countryCode.toUpperCase())
    : undefined;
  let localDigits = v.replace(/\D/g, '');

  if (matchedCountry) {
    const dialDigits = matchedCountry.dialCode.replace(/\D/g, '');
    if (v.startsWith('+') && dialDigits && localDigits.startsWith(dialDigits)) {
      localDigits = localDigits.slice(dialDigits.length);
    }
  } else if (v.startsWith('+')) {
    matchedCountry = COUNTRIES_BY_DIAL_DESC.find((item) => v.startsWith(item.dialCode));
    if (matchedCountry) {
      const dialDigits = matchedCountry.dialCode.replace(/\D/g, '');
      localDigits = localDigits.slice(dialDigits.length);
    }
  }

  const totalDigits = v.replace(/\D/g, '');

  if (matchedCountry) {
    if (
      localDigits.length < matchedCountry.phoneMin ||
      localDigits.length > matchedCountry.phoneMax ||
      totalDigits.length > 15
    ) {
      return formatCountryPhoneError(matchedCountry);
    }
    if (/^0+$/.test(localDigits) || /^0{3,}/.test(localDigits) || /^(\d)\1{4,}$/.test(localDigits)) {
      return formatCountryPhoneError(matchedCountry);
    }
    if (matchedCountry.phonePattern) {
      const re = new RegExp(matchedCountry.phonePattern);
      if (!re.test(localDigits)) {
        return formatCountryPhoneError(matchedCountry);
      }
    }
    return null;
  }

  // Standalone phone field without explicit country code
  if (totalDigits.length < 7 || totalDigits.length > 15) {
    return 'Phone number must be 7 to 15 digits (10 digits starting with 6–9 for India).';
  }
  if (/^0+$/.test(totalDigits) || /^0{3,}/.test(totalDigits) || /^(\d)\1{6,}$/.test(totalDigits)) {
    return 'Enter a valid phone number (cannot start with 000 or repeat one digit).';
  }
  return null;
}

export function validatePersonName(
  value: string,
  required = false,
  label = 'Full name',
): string | null {
  const v = value.trim();
  if (!v) return required ? `${label} is required.` : null;
  if (v.length < 2) return `${label} must be at least 2 characters.`;
  if (v.length > 120) return `${label} cannot exceed 120 characters.`;
  if (/\d/.test(v)) {
    return `${label} cannot contain numbers (use letters and spaces only).`;
  }
  if (/[^\p{L}\s]/u.test(v)) {
    return `${label} cannot contain special characters (use letters and spaces only).`;
  }
  if (!/\p{L}/u.test(v)) {
    return `Enter a valid ${label.toLowerCase()} using letters only.`;
  }
  return null;
}

export function validateNationality(
  value: string,
  required = false,
  requireListed = true,
): string | null {
  const v = value.trim();
  if (!v) return required ? 'Nationality is required.' : null;
  if (/\d/.test(v) || v.startsWith('+')) {
    return 'Nationality cannot contain numbers or dial codes. Select a country from the list.';
  }
  if (/[^\p{L}\s.'()-]/u.test(v)) {
    return 'Nationality cannot contain special characters. Select a country from the list.';
  }
  if (requireListed && !findCountry(v)) {
    return 'Select a valid country or nationality from the list (e.g. India, United States, United Kingdom).';
  }
  if (v.length < 2 || !/\p{L}/u.test(v)) {
    return 'Enter a valid country or nationality name.';
  }
  return null;
}

export function validateSacCode(value: string, required = false): string | null {
  const v = value.trim();
  if (!v) return required ? 'SAC code is required.' : null;
  if (!SAC_CODE_REGEX.test(v)) {
    return 'Enter a valid 4 to 6 digit GST SAC code (e.g. 996311).';
  }
  return null;
}

export function validateCode(
  value: string,
  required = false,
  label = 'Code',
): string | null {
  const v = value.trim();
  if (!v) return required ? `${label} is required.` : null;
  if (!CODE_REGEX.test(v)) {
    return `${label} must be 2–32 characters using letters, numbers, -, _, or . (no spaces).`;
  }
  return null;
}

export function validateIsoDate(
  value: string,
  required = false,
  label = 'Date',
  min?: string | null,
  max?: string | null,
): string | null {
  const v = value.trim();
  if (!v) return required ? `${label} is required.` : null;
  if (!ISO_DATE_REGEX.test(v)) {
    return `${label} must be a valid date (YYYY-MM-DD).`;
  }
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return `Enter a valid calendar date for ${label.toLowerCase()}.`;
  }
  if (min && ISO_DATE_REGEX.test(min) && v < min) {
    return `${label} cannot be earlier than ${min}.`;
  }
  if (max && ISO_DATE_REGEX.test(max) && v > max) {
    return `${label} cannot be later than ${max}.`;
  }
  return null;
}

export function validateGstin(value: string, required = false): string | null {
  const v = value.trim().toUpperCase();
  if (!v) return required ? '15-character GSTIN is required.' : null;
  if (!GSTIN_REGEX.test(v)) {
    return 'Enter a valid 15-character GSTIN (e.g. 27AAACG1234F1Z8).';
  }
  const stateCode = Number(v.slice(0, 2));
  if (stateCode < 1 || stateCode > 38) {
    return 'First 2 digits of GSTIN must be a valid Indian state code (01–38).';
  }
  return null;
}

export function validatePan(value: string, required = false): string | null {
  const v = value.trim().toUpperCase();
  if (!v) return required ? '10-character PAN number is required.' : null;
  if (!PAN_REGEX.test(v)) {
    return 'Enter a valid 10-character PAN (e.g. ABCDE1234F).';
  }
  return null;
}

export function validateFssai(value: string, required = false): string | null {
  const v = value.trim().replace(/\s+/g, '');
  if (!v) return required ? '14-digit FSSAI license number is required.' : null;
  if (!FSSAI_REGEX.test(v)) {
    return 'FSSAI license number must be exactly 14 digits.';
  }
  return null;
}

export function validateUpiVpa(value: string, required = false): string | null {
  const v = value.trim();
  if (!v) return required ? 'Merchant UPI ID (VPA) is required.' : null;
  if (!UPI_VPA_REGEX.test(v)) {
    return 'Enter a valid UPI ID (e.g. hotelname@okicici or 9876543210@paytm).';
  }
  return null;
}

export function validateIfsc(value: string, required = false): string | null {
  const v = value.trim().toUpperCase();
  if (!v) return required ? '11-character bank IFSC code is required.' : null;
  if (!IFSC_REGEX.test(v)) {
    return 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).';
  }
  return null;
}

export function validateSlug(value: string, required = true): string | null {
  const v = value.trim();
  if (!v) return required ? 'Organization code is required.' : null;
  if (v.length < 2) return 'Organization code must be at least 2 characters.';
  if (!SLUG_REGEX.test(v)) {
    return 'Use lowercase letters, numbers, and hyphens only (no spaces or special characters).';
  }
  return null;
}

export function validateIpv4(value: string, required = false): string | null {
  const v = value.trim();
  if (!v) return required ? 'LAN IP address is required.' : null;
  if (!IPV4_REGEX.test(v)) {
    return 'Enter a valid IPv4 address (e.g. 192.168.1.50).';
  }
  return null;
}

export function validateUrl(value: string, required = false): string | null {
  const v = value.trim();
  if (!v) return required ? 'URL is required.' : null;
  try {
    const u = new URL(v);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return 'URL must start with https:// or http://.';
    }
    return null;
  } catch {
    return 'Enter a valid URL starting with https:// or http://.';
  }
}

export function validatePassword(value: string, minLen = 8, required = true): string | null {
  if (!value) return required ? 'Password is required.' : null;
  if (value.length < minLen) {
    return `Password must be at least ${minLen} characters.`;
  }
  if (value.length > 200) {
    return 'Password cannot exceed 200 characters.';
  }
  return null;
}

export function validateOtp(value: string, required = true): string | null {
  const v = value.trim();
  if (!v) return required ? '6-digit verification code is required.' : null;
  if (!OTP_REGEX.test(v)) return 'Enter the exact 6-digit numeric code.';
  return null;
}

export function validateIdentityNumber(
  idType: string,
  value: string,
  required = true,
): string | null {
  const v = value.trim();
  if (!v) return required ? 'Identity number is required.' : null;
  const kind = (idType || '').toLowerCase();
  if (kind === 'aadhaar' || kind === 'aadhaar_masked') {
    if (!AADHAAR_LAST4_REGEX.test(v)) {
      return 'Enter only the last 4 digits of the Aadhaar number.';
    }
  } else if (kind === 'passport') {
    if (!/^[A-Za-z0-9]{5,20}$/.test(v)) {
      return 'Passport number must be 5 to 20 alphanumeric characters.';
    }
  } else if (v.length < 3 || v.length > 60) {
    return 'Identity number must be between 3 and 60 characters.';
  }
  return null;
}

export function validateCashCompliance(
  method: string,
  amountVal: number,
  panVal?: string,
): { amountError: string | null; panError: string | null } {
  let amountError: string | null = null;
  let panError: string | null = null;

  if (!Number.isFinite(amountVal) || amountVal <= 0) {
    amountError = 'Enter a valid payment amount greater than zero.';
  } else if (method === 'cash' && amountVal >= 200_000) {
    amountError =
      'Sec 269ST prohibits cash receipts of ₹2,00,000 or more. Use UPI, Card, or Bank Transfer.';
  }

  if (method === 'cash' && Number.isFinite(amountVal) && amountVal > 50_000) {
    const pan = (panVal || '').trim().toUpperCase();
    if (!pan) {
      panError = 'Rule 114B requires guest PAN number for cash payments above ₹50,000.';
    } else if (!PAN_REGEX.test(pan)) {
      panError = 'Enter a valid 10-character PAN (e.g. ABCDE1234F).';
    }
  }

  return { amountError, panError };
}

function getFieldDisplayLabel(el: HTMLElement, form?: HTMLFormElement | null): string {
  const explicit = el.getAttribute('data-label') || el.getAttribute('aria-label');
  if (explicit) return explicit.replace(/\*/g, '').trim();

  const id = el.getAttribute('id');
  if (id && form) {
    const labelEl = form.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (labelEl?.textContent) {
      return labelEl.textContent.replace(/\*/g, '').trim();
    }
  }

  const wrappingLabel = el.closest('label');
  if (wrappingLabel) {
    const clone = wrappingLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, select, textarea, button, [data-pms-error]').forEach((n) => n.remove());
    const text = clone.textContent?.replace(/\*/g, '').trim();
    if (text) return text;
  }

  const parentDivLabel = el.parentElement?.querySelector(':scope > label');
  if (parentDivLabel?.textContent) {
    return parentDivLabel.textContent.replace(/\*/g, '').trim();
  }

  const rawName = el.getAttribute('name');
  if (rawName) {
    return rawName
      .replace(/([A-Z])/g, ' $1')
      .replace(/[_-]+/g, ' ')
      .trim()
      .replace(/^\w/, (c) => c.toUpperCase());
  }
  return 'This field';
}

function getFormValue(form: HTMLFormElement | null | undefined, name: string): string {
  if (!form) return '';
  const target = form.elements.namedItem(name);
  if (!target) return '';
  if (target instanceof RadioNodeList) return target.value;
  if ('value' in target) return String((target as HTMLInputElement).value ?? '');
  return '';
}

function isHiddenOrIgnored(el: HTMLElement): boolean {
  if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) return true;
  if (el.hasAttribute('data-skip-validation') || el.closest('[data-skip-validation]')) return true;
  if (el instanceof HTMLInputElement && el.type === 'hidden') {
    return !el.hasAttribute('data-pms-picker-input');
  }
  // Ignore elements inside collapsed/hidden sections
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') {
    return true;
  }
  return false;
}

/**
 * Validates any standard form element or custom picker hidden input using:
 * 1) Explicit `data-validate` directives
 * 2) Standard HTML attributes (required, type, min, max, minLength, maxLength, pattern)
 * 3) Hospitality semantic field name inference + cross-field checks
 */
export function validateFormField(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  form?: HTMLFormElement | null,
): string | null {
  if (isHiddenOrIgnored(el)) return null;

  const ownerForm = form ?? el.form;
  const val = el.value ?? '';
  const trimmed = val.trim();
  const name = el.getAttribute('name') || '';
  const lowerName = name.toLowerCase();
  const required = el.required || el.getAttribute('aria-required') === 'true';
  const label = getFieldDisplayLabel(el, ownerForm);

  // 1. Required check
  if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    if (required && !el.checked) {
      return `Please confirm ${label.toLowerCase()}.`;
    }
    return null;
  }

  if (el instanceof HTMLInputElement && el.type === 'file') {
    if (required && (!el.files || el.files.length === 0)) {
      return `Please upload or capture ${label.toLowerCase()}.`;
    }
    return null;
  }

  if (required && !trimmed) {
    return `${label} is required.`;
  }

  if (!trimmed) {
    // Special conditional cross-field check: overrideReason required when manual override set
    if (lowerName === 'overridereason' && ownerForm) {
      const hasOverride =
        getFormValue(ownerForm, 'unitRateOverride').trim() !== '' ||
        getFormValue(ownerForm, 'hourlyRateOverride').trim() !== '' ||
        getFormValue(ownerForm, 'priceOverride').trim() !== '';
      if (hasOverride) return 'Enter a reason for the manual rate override.';
    }
    // Conditional Rule 114B check: cash > ₹50,000 requires PAN
    if (lowerName === 'pannumber' && ownerForm) {
      const method = getFormValue(ownerForm, 'method').toLowerCase();
      const amt = Number(getFormValue(ownerForm, 'amount'));
      if (method === 'cash' && Number.isFinite(amt) && amt > 50_000) {
        return 'Rule 114B requires a valid 10-char PAN for cash payments exceeding ₹50,000.';
      }
    }
    return null;
  }

  // 2. Explicit data-validate rules
  const explicitRules = (el.getAttribute('data-validate') || '')
    .split(/[\s,|]+/)
    .map((r) => r.trim())
    .filter(Boolean);

  for (const rule of explicitRules) {
    if (rule === 'email') {
      const err = validateEmail(trimmed, required);
      if (err) return err;
    } else if (rule === 'phone') {
      const err = validatePhone(trimmed, required);
      if (err) return err;
    } else if (rule === 'gstin') {
      const err = validateGstin(trimmed, required);
      if (err) return err;
    } else if (rule === 'pan') {
      const err = validatePan(trimmed, required);
      if (err) return err;
    } else if (rule === 'fssai') {
      const err = validateFssai(trimmed, required);
      if (err) return err;
    } else if (rule === 'upi') {
      const err = validateUpiVpa(trimmed, required);
      if (err) return err;
    } else if (rule === 'ifsc') {
      const err = validateIfsc(trimmed, required);
      if (err) return err;
    } else if (rule === 'slug') {
      const err = validateSlug(trimmed, required);
      if (err) return err;
    } else if (rule === 'ipv4') {
      const err = validateIpv4(trimmed, required);
      if (err) return err;
    } else if (rule === 'url') {
      const err = validateUrl(trimmed, required);
      if (err) return err;
    } else if (rule === 'otp') {
      const err = validateOtp(trimmed, required);
      if (err) return err;
    } else if (rule === 'aadhaar4') {
      if (!AADHAAR_LAST4_REGEX.test(trimmed)) return 'Enter only the last 4 digits of Aadhaar.';
    } else if (rule === 'person-name') {
      const err = validatePersonName(trimmed, required, label);
      if (err) return err;
    } else if (rule === 'nationality') {
      const err = validateNationality(trimmed, required);
      if (err) return err;
    } else if (rule === 'sac') {
      const err = validateSacCode(trimmed, required);
      if (err) return err;
    } else if (rule === 'code') {
      const err = validateCode(trimmed, required, label);
      if (err) return err;
    } else if (rule === 'gt0') {
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num <= 0) return `${label} must be greater than 0.`;
    } else if (rule.startsWith('min-password:')) {
      const minLen = Number(rule.split(':')[1] || '8');
      const err = validatePassword(val, minLen, required);
      if (err) return err;
    } else if (rule.startsWith('match:')) {
      const targetName = rule.split(':')[1];
      const otherVal = getFormValue(ownerForm, targetName);
      if (otherVal !== val) return 'Passwords do not match.';
    }
  }

  // 3. HTML type / length / numeric / pattern checks
  if (el instanceof HTMLInputElement) {
    if (el.type === 'email') {
      const err = validateEmail(trimmed, required);
      if (err) return err;
    } else if (el.type === 'url') {
      const err = validateUrl(trimmed, required);
      if (err) return err;
    } else if (el.type === 'tel') {
      const err = validatePhone(trimmed, required);
      if (err) return err;
    } else if (el.type === 'number') {
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return `${label} must be a valid number.`;
      if (el.min !== '' && Number.isFinite(Number(el.min)) && num < Number(el.min)) {
        return `${label} must be at least ${el.min}.`;
      }
      if (el.max !== '' && Number.isFinite(Number(el.max)) && num > Number(el.max)) {
        return `${label} cannot exceed ${el.max}.`;
      }
    }

    if (el.minLength > 0 && trimmed.length < el.minLength) {
      return `${label} must be at least ${el.minLength} characters.`;
    }
    if (el.maxLength > 0 && trimmed.length > el.maxLength) {
      return `${label} cannot exceed ${el.maxLength} characters.`;
    }
    if (el.pattern) {
      try {
        const re = new RegExp(`^(?:${el.pattern})$`);
        if (!re.test(trimmed)) {
          return el.title || `Invalid format for ${label}.`;
        }
      } catch {
        // ignore invalid regex patterns
      }
    }
  } else if (el instanceof HTMLTextAreaElement) {
    if (el.minLength > 0 && trimmed.length < el.minLength) {
      return `${label} must be at least ${el.minLength} characters.`;
    }
    if (el.maxLength > 0 && trimmed.length > el.maxLength) {
      return `${label} cannot exceed ${el.maxLength} characters.`;
    }
  }

  // 4. Semantic hospitality inference by field name
  if (lowerName === 'gstin' || lowerName === 'hotelgstin' || lowerName === 'guestgstin') {
    return validateGstin(trimmed, required);
  }
  if (lowerName === 'pan' || lowerName === 'pannumber') {
    return validatePan(trimmed, required);
  }
  if (lowerName === 'fssai' || lowerName === 'fssailicensenumber') {
    return validateFssai(trimmed, required);
  }
  if (lowerName === 'upiid') {
    return validateUpiVpa(trimmed, required);
  }
  if (lowerName === 'ifsc' || lowerName === 'ifsccode') {
    return validateIfsc(trimmed, required);
  }
  if (lowerName === 'saccode' || lowerName === 'sac') {
    return validateSacCode(trimmed, required);
  }
  if (
    lowerName === 'fullname' ||
    lowerName === 'guestname' ||
    lowerName === 'ownername' ||
    lowerName === 'managername' ||
    lowerName === 'contactperson' ||
    lowerName === 'attendantname' ||
    lowerName === 'findername' ||
    lowerName === 'payername'
  ) {
    return validatePersonName(trimmed, required, label);
  }
  if (
    lowerName === 'accountcode' ||
    lowerName === 'outletcode' ||
    lowerName === 'hotelcode' ||
    lowerName === 'terminalid'
  ) {
    return validateCode(trimmed, required, label);
  }
  if (lowerName === 'ipaddress') {
    return validateIpv4(trimmed, required);
  }
  if (lowerName === 'port') {
    const p = Number(trimmed);
    if (!Number.isInteger(p) || p < 1 || p > 65535) {
      return 'Port must be a whole number between 1 and 65535.';
    }
  }
  if (
    lowerName === 'phone' ||
    lowerName === 'guestphone' ||
    lowerName === 'contactphone' ||
    lowerName === 'receptionphone' ||
    lowerName === 'receptionwhatsapp' ||
    lowerName === 'customerphone' ||
    lowerName === 'payerphone' ||
    lowerName === 'guestcontact'
  ) {
    return validatePhone(trimmed, required);
  }
  if (el instanceof HTMLInputElement && el.hasAttribute('data-pms-picker-input')) {
    const minDate = el.getAttribute('data-min-date');
    const maxDate = el.getAttribute('data-max-date');
    if (minDate !== null || maxDate !== null || lowerName === 'dateofbirth' || lowerName === 'checkin' || lowerName === 'checkout') {
      const dateErr = validateIsoDate(trimmed, required, label, minDate, maxDate);
      if (dateErr) return dateErr;
    }
  }
  if (
    lowerName === 'email' ||
    lowerName === 'guestemail' ||
    lowerName === 'contactemail' ||
    lowerName === 'newemail' ||
    lowerName === 'owneremail'
  ) {
    return validateEmail(trimmed, required);
  }
  if (lowerName === 'googlereviewurl' || lowerName === 'webhookurl') {
    return validateUrl(trimmed, required);
  }
  if (lowerName === 'cardlastfour') {
    if (!/^\d{4}$/.test(trimmed)) return 'Enter the last 4 digits of the card.';
  }
  if (lowerName === 'slug' || lowerName === 'tenant') {
    if (lowerName === 'slug') return validateSlug(trimmed, required);
    if (trimmed.length < 2) return 'Organization code must be at least 2 characters.';
  }
  if (lowerName === 'confirmpassword' && ownerForm) {
    const primaryPw = getFormValue(ownerForm, 'newPassword') || getFormValue(ownerForm, 'password');
    if (primaryPw && primaryPw !== val) return 'The passwords do not match.';
  }
  if (lowerName === 'newpassword' && val.length < 10) {
    return 'New password must be at least 10 characters.';
  }
  if (lowerName === 'checkout' && ownerForm) {
    const checkInVal = getFormValue(ownerForm, 'checkIn').trim();
    const rateMode = getFormValue(ownerForm, 'rateMode').trim();
    if (checkInVal && ISO_DATE_REGEX.test(checkInVal) && ISO_DATE_REGEX.test(trimmed)) {
      if (rateMode === 'hourly' ? trimmed < checkInVal : trimmed <= checkInVal) {
        return rateMode === 'hourly'
          ? 'Check-out date cannot be before check-in date.'
          : 'Check-out date must be after check-in date.';
      }
    }
  }
  if (lowerName === 'checkouttime' && ownerForm) {
    const checkInVal = getFormValue(ownerForm, 'checkIn').trim();
    const checkOutVal = getFormValue(ownerForm, 'checkOut').trim();
    const checkInTimeVal = getFormValue(ownerForm, 'checkInTime').trim();
    if (
      checkInVal &&
      checkOutVal &&
      checkInVal === checkOutVal &&
      TIME_24_REGEX.test(checkInTimeVal) &&
      TIME_24_REGEX.test(trimmed) &&
      trimmed <= checkInTimeVal
    ) {
      return 'Check-out time must be later than check-in time.';
    }
  }
  if (lowerName === 'endtime' && ownerForm) {
    const startVal = getFormValue(ownerForm, 'startTime').trim();
    if (TIME_24_REGEX.test(startVal) && TIME_24_REGEX.test(trimmed) && trimmed <= startVal) {
      return 'Event end time must be after start time.';
    }
  }
  if (lowerName === 'amount' && ownerForm) {
    const method = getFormValue(ownerForm, 'method').toLowerCase();
    const amt = Number(trimmed);
    if (method === 'cash' && Number.isFinite(amt) && amt >= 200_000) {
      return 'Sec 269ST prohibits cash receipts of ₹2,00,000 or more. Use UPI, Card, or Bank Transfer.';
    }
  }

  return null;
}
