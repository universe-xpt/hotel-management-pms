import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { decryptSensitiveField } from '../common/field-encryption';

export interface LiveTerminalRecord {
  id: string;
  name: string;
  terminalId: string;
  merchantId?: string | null;
  provider: string;
  connectionType: string;
  ipAddress?: string | null;
  port?: number | null;
  liveMode: boolean;
  metadata?: Record<string, any> | null;
  apiKeyCiphertext?: Buffer | null;
  apiKeyIv?: Buffer | null;
  apiKeyAuthTag?: Buffer | null;
  webhookSecretCiphertext?: Buffer | null;
  webhookSecretIv?: Buffer | null;
  webhookSecretAuthTag?: Buffer | null;
}

export interface OutboundDispatchResult {
  externalRef: string;
  gatewayTxnId?: string;
  qrPayload?: string;
  rawResponse: Record<string, any>;
}

const DEFAULT_PROVIDER_ENDPOINTS: Record<string, string> = {
  pine_labs: 'https://www.plutuscloudservice.in:8201/API/CloudBasedIntegration/V1/UploadBilledTransaction',
  paytm_edc: 'https://securegw.paytm.in/ecr/payment/request',
  razorpay_pos: 'https://api.razorpay.com/v1/payments/qr_codes',
  phonepe_qr: 'https://api.phonepe.com/apis/hermes/pg/v1/pay',
  bharatpe_qr: 'https://api-ebanking.bharatpe.in/api/v1/qr/create',
  cashfree_qr: 'https://api.cashfree.com/pg/orders',
  mswipe: 'https://api.mswipe.com/v1/edc/push',
  innoviti: 'https://cloud.innoviti.com/api/v1/sale',
  stripe_terminal: 'https://api.stripe.com/v1/terminal/readers/process_payment_intent',
};

export async function dispatchLiveTerminalCharge(params: {
  terminal: LiveTerminalRecord;
  amount: number;
  currency: string;
  folioId: string;
  externalRef: string;
  guestName?: string;
}): Promise<OutboundDispatchResult> {
  const { terminal, amount, currency, folioId, externalRef, guestName } = params;
  const apiKey = decryptSensitiveField(terminal.apiKeyCiphertext, terminal.apiKeyIv, terminal.apiKeyAuthTag);
  const secretKey = decryptSensitiveField(
    terminal.webhookSecretCiphertext,
    terminal.webhookSecretIv,
    terminal.webhookSecretAuthTag,
  );

  if (!apiKey) {
    throw new BadRequestException({
      code: 'LIVE_CREDENTIALS_REQUIRED',
      message: `Live Gateway Mode is enabled on "${terminal.name}", but no Merchant API Key is configured. Add the API key in Settings or switch the terminal to Sandbox Mode.`,
    });
  }

  const endpointUrl =
    (typeof terminal.metadata?.apiEndpoint === 'string' && terminal.metadata.apiEndpoint.trim()) ||
    (terminal.connectionType === 'local_ip' && terminal.ipAddress
      ? `http://${terminal.ipAddress}:${terminal.port || 8080}/api/v1/sale`
      : DEFAULT_PROVIDER_ENDPOINTS[terminal.provider]);

  if (!endpointUrl) {
    throw new BadRequestException({
      code: 'LIVE_ENDPOINT_REQUIRED',
      message: `No Cloud API or Local IP endpoint is configured for provider "${terminal.provider}".`,
    });
  }

  let headers: Record<string, string> = { 'content-type': 'application/json' };
  let payload: Record<string, any>;

  if (terminal.provider === 'razorpay_pos') {
    const authToken = Buffer.from(`${apiKey}:${secretKey || ''}`).toString('base64');
    headers.authorization = `Basic ${authToken}`;
    payload = {
      type: 'upi_qr',
      name: terminal.name,
      usage: 'single_use',
      fixed_amount: true,
      payment_amount: Math.round(amount * 100),
      description: `Folio Settlement (${externalRef})`,
      notes: { folioId, externalRef, terminalId: terminal.terminalId },
    };
  } else if (terminal.provider === 'cashfree_qr') {
    headers['x-client-id'] = apiKey;
    if (secretKey) headers['x-client-secret'] = secretKey;
    headers['x-api-version'] = '2023-08-01';
    payload = {
      order_id: externalRef,
      order_amount: amount,
      order_currency: currency || 'INR',
      customer_details: {
        customer_id: folioId.slice(0, 32),
        customer_name: guestName || 'Hotel Guest',
        customer_phone: '9999999999',
      },
      order_note: `Folio ${folioId}`,
    };
  } else if (terminal.provider === 'pine_labs') {
    payload = {
      TransactionNumber: externalRef,
      SequenceNumber: 1,
      AllowedPaymentMode: '1,10',
      Amount: Math.round(amount * 100),
      MerchantID: terminal.merchantId || '',
      SecurityToken: apiKey,
      IMEI: terminal.terminalId,
      AutoCancelDurationInMinutes: 5,
    };
  } else if (terminal.provider === 'paytm_edc') {
    payload = {
      head: { requestTimeStamp: new Date().toISOString(), channelId: 'EDC', version: '3.1' },
      body: {
        paytmMid: terminal.merchantId || '',
        paytmTid: terminal.terminalId,
        merchantTransactionId: externalRef,
        transactionAmount: Math.round(amount * 100),
        merchantExtendedInfo: { folioId },
      },
      securityKey: apiKey,
    };
  } else {
    headers.authorization = `Bearer ${apiKey}`;
    payload = {
      terminalId: terminal.terminalId,
      merchantId: terminal.merchantId || undefined,
      provider: terminal.provider,
      amount,
      currency: currency || 'INR',
      externalRef,
      folioId,
      guestName,
    };
  }

  let res: Response;
  try {
    res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err: any) {
    throw new BadGatewayException({
      code: 'POS_PROVIDER_UNREACHABLE',
      message: `Could not reach ${terminal.provider} endpoint (${err?.message || 'network timeout'}). Check terminal connectivity or switch to Sandbox Mode.`,
    });
  }

  const parsed = await res.json().catch(() => ({ rawStatus: res.status }));
  if (!res.ok) {
    const providerMsg = parsed?.error?.description || parsed?.message || parsed?.ResponseMessage || `HTTP ${res.status}`;
    throw new BadGatewayException({
      code: 'POS_PROVIDER_ERROR',
      message: `${terminal.provider} rejected charge push: ${providerMsg}`,
    });
  }

  return {
    externalRef,
    gatewayTxnId: String(parsed?.id || parsed?.order_id || parsed?.PlutusTransactionReferenceID || externalRef),
    qrPayload:
      typeof parsed?.image_url === 'string'
        ? parsed.image_url
        : typeof parsed?.qrCode === 'string'
        ? parsed.qrCode
        : undefined,
    rawResponse: parsed,
  };
}

/**
 * Verifies vendor webhook signatures using HMAC-SHA256 when a terminal webhookSecret is configured.
 * Supports hex and base64 digests across Razorpay, Cashfree, Paytm, Pine Labs, PhonePe, and generic headers.
 */
export function verifyVendorWebhookHmac(params: {
  rawBody: Buffer | string;
  headers: Record<string, string | string[] | undefined>;
  secret: string;
}): boolean {
  const { rawBody, headers, secret } = params;
  const getHeader = (name: string) => {
    const v = headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] : v;
  };

  const suppliedRaw =
    getHeader('x-razorpay-signature') ||
    getHeader('x-webhook-signature') ||
    getHeader('x-pine-labs-signature') ||
    getHeader('x-paytm-signature') ||
    getHeader('x-verify') ||
    getHeader('x-signature');

  if (!suppliedRaw) return false;

  const cleanSupplied = suppliedRaw.replace(/^sha256=/i, '').split('###')[0].trim();
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');

  const expectedHex = createHmac('sha256', secret).update(bodyBuf).digest('hex');
  const expectedBase64 = createHmac('sha256', secret).update(bodyBuf).digest('base64');

  const aHex = Buffer.from(cleanSupplied.toLowerCase(), 'utf8');
  const bHex = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (aHex.length === bHex.length && timingSafeEqual(aHex, bHex)) return true;

  const aB64 = Buffer.from(cleanSupplied, 'utf8');
  const bB64 = Buffer.from(expectedBase64, 'utf8');
  if (aB64.length === bB64.length && timingSafeEqual(aB64, bB64)) return true;

  return false;
}
