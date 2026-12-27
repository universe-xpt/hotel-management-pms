import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const PURPOSE = 'onboard_email_verified';
const TOKEN_TTL_MS = 60 * 60 * 1000; // 60 minutes to complete Step 4 (+ future payment checkout)

export function hashOnboardOtp(email: string, otp: string): string {
  return createHash('sha256')
    .update(`onboard-otp:${email.toLowerCase().trim()}:${otp.trim()}`)
    .digest('hex');
}

export function signOnboardEmailVerificationToken(email: string, secret: string, nowMs = Date.now()): string {
  const payload = Buffer.from(
    JSON.stringify({
      purpose: PURPOSE,
      email: email.toLowerCase().trim(),
      exp: nowMs + TOKEN_TTL_MS,
    }),
  ).toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOnboardEmailVerificationToken(
  token: string,
  expectedEmail: string,
  secret: string,
  nowMs = Date.now(),
): boolean {
  if (!token || !secret) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expectedSig = createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      purpose?: string;
      email?: string;
      exp?: number;
    };
    if (payload.purpose !== PURPOSE) return false;
    if (typeof payload.exp !== 'number' || payload.exp <= nowMs) return false;
    return payload.email === expectedEmail.toLowerCase().trim();
  } catch {
    return false;
  }
}
