import { env } from '../config';

export interface TransactionalEmailInput {
  to: string;
  toName?: string;
  subject: string;
  html: string;
}

export function isEmailConfigured(): boolean {
  return Boolean(env.emailFrom && (env.brevoApiKey || env.resendApiKey));
}

function parseSender(rawFrom: string): { name?: string; email: string } {
  const trimmed = rawFrom.trim();
  const match = trimmed.match(/^([^<]+)<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim(), email: match[2].trim() };
  }
  return { email: trimmed };
}

/**
 * Dispatches transactional email over HTTPS (port 443, works on Render Free).
 * Prefers Brevo HTTP API when BREVO_API_KEY is configured, otherwise falls back to Resend.
 */
export async function sendTransactionalEmail(input: TransactionalEmailInput): Promise<void> {
  if (!isEmailConfigured()) {
    throw new Error('Email provider is not configured (set BREVO_API_KEY or RESEND_API_KEY, plus EMAIL_FROM).');
  }

  if (env.brevoApiKey) {
    const sender = parseSender(env.emailFrom);
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': env.brevoApiKey,
      },
      body: JSON.stringify({
        sender: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
        to: [input.toName ? { email: input.to, name: input.toName } : { email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Brevo returned status ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    return;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.resendApiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: env.emailFrom,
      to: [input.to],
      subject: input.subject,
      html: input.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Resend returned status ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
  }
}

export function accountActivationUrl(baseUrl: string, token: string): string {
  const url = new URL('/activate', baseUrl);
  url.searchParams.set('token', token);
  return url.toString();
}
