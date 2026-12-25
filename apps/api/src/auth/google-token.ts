import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  fullName: string;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

async function fetchGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > Date.now()) {
    return cachedJwks.keys;
  }

  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new UnauthorizedException({
      code: 'GOOGLE_CERTS_UNAVAILABLE',
      message: 'Could not reach Google identity certificates. Please try again.',
    });
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600_000;

  const data = (await res.json()) as { keys?: GoogleJwk[] };
  if (!Array.isArray(data?.keys) || data.keys.length === 0) {
    throw new UnauthorizedException({
      code: 'GOOGLE_CERTS_INVALID',
      message: 'Google identity certificates payload was empty.',
    });
  }

  cachedJwks = { keys: data.keys, expiresAt: Date.now() + ttlMs };
  return data.keys;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

/**
 * Cryptographically verifies a Google Identity Services (One Tap / Sign in with Google)
 * RS256 ID Token against Google's official JWKS keys without requiring third-party SDKs.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
  options?: {
    jwksLoader?: (forceRefresh?: boolean) => Promise<GoogleJwk[]>;
    nowMs?: number;
  },
): Promise<VerifiedGoogleIdentity> {
  const parts = (idToken || '').trim().split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedException({
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Malformed Google sign-in token.',
    });
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    exp?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean | string;
    name?: string;
  };

  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new UnauthorizedException({
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Google sign-in token could not be decoded.',
    });
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new UnauthorizedException({
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Unsupported Google token signing algorithm.',
    });
  }

  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (!payload.exp || Number(payload.exp) <= nowSec) {
    throw new UnauthorizedException({
      code: 'GOOGLE_TOKEN_EXPIRED',
      message: 'Google sign-in session expired. Please click Continue with Google again.',
    });
  }

  if (
    payload.iss !== 'https://accounts.google.com' &&
    payload.iss !== 'accounts.google.com'
  ) {
    throw new UnauthorizedException({
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Google token issuer mismatch.',
    });
  }

  if (!expectedClientId || payload.aud !== expectedClientId) {
    throw new UnauthorizedException({
      code: 'GOOGLE_AUDIENCE_MISMATCH',
      message: 'Google Client ID mismatch for this application.',
    });
  }

  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!payload.email || !emailVerified || !payload.sub) {
    throw new UnauthorizedException({
      code: 'GOOGLE_EMAIL_UNVERIFIED',
      message: 'Your Google account email must be verified before signing in.',
    });
  }

  const loader = options?.jwksLoader ?? fetchGoogleJwks;
  let keys = await loader(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await loader(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }

  if (!jwk) {
    throw new UnauthorizedException({
      code: 'GOOGLE_KEY_NOT_FOUND',
      message: 'Google signing key could not be matched.',
    });
  }

  const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(sigB64, 'base64url');
  const valid = verify('RSA-SHA256', signingInput, publicKey, signature);

  if (!valid) {
    throw new UnauthorizedException({
      code: 'INVALID_GOOGLE_SIGNATURE',
      message: 'Google sign-in signature verification failed.',
    });
  }

  return {
    sub: payload.sub,
    email: payload.email.toLowerCase().trim(),
    fullName: (payload.name || payload.email.split('@')[0] || 'Staff User').trim(),
  };
}
