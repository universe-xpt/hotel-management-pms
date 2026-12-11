import { BadRequestException, Body, Controller, Headers, Logger, NotFoundException, Param, ParseUUIDPipe, Post, Req, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../auth/public';
import { decryptSensitiveField } from '../common/field-encryption';
import { DbService } from '../db/db.service';
import { PaymentEventsService } from './payment-events.service';
import { verifyVendorWebhookHmac } from './pos-adapters';

@Controller('public/payments')
export class PaymentWebhooksController {
  private readonly logger = new Logger('PaymentWebhooksController');

  constructor(
    private readonly db: DbService,
    private readonly paymentEvents: PaymentEventsService,
  ) {}

  /**
   * Universal Omnichannel Webhook Endpoint for any provider:
   * Pine Labs, Paytm EDC/QR, Razorpay POS/QR, PhonePe, BharatPe, Cashfree, Mswipe, Innoviti.
   *
   * - If payload references a matching `payment_intents.external_ref` or `folioId`,
   *   it automatically settles that folio in real time and pushes SSE to the cashier UI.
   * - If payment happened directly on a standalone QR Box / Soundbox without a `folioId`,
   *   it stores the receipt in `unmatched_payment_receipts` so front desk can claim it in 1 click.
   */
  @Public()
  @Post('webhook/:tenantId/:propertyId/:webhookKey/:provider')
  async receiveProviderWebhook(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
    @Param('webhookKey') webhookKey: string,
    @Param('provider') provider: string,
    @Headers() headers: Record<string, string>,
    @Body() body: Record<string, any>,
    @Req() req: { rawBody?: Buffer },
  ) {
    return this.db.withTenant(tenantId, propertyId, async (c) => {
      const prop = (
        await c.query(
          `SELECT id, payment_webhook_key AS "paymentWebhookKey"
           FROM properties WHERE id = $1 AND tenant_id = $2`,
          [propertyId, tenantId],
        )
      ).rows[0];

      if (!prop || !prop.paymentWebhookKey) {
        throw new NotFoundException({ code: 'PROPERTY_NOT_FOUND', message: 'Webhook endpoint invalid' });
      }

      const expectedBuf = Buffer.from(String(prop.paymentWebhookKey));
      const suppliedBuf = Buffer.from(String(webhookKey || ''));
      if (expectedBuf.length !== suppliedBuf.length || !timingSafeEqual(expectedBuf, suppliedBuf)) {
        throw new BadRequestException({ code: 'INVALID_WEBHOOK_KEY', message: 'Invalid property webhook key' });
      }

      const rawTerminalId = String(body?.terminalId || body?.payload?.payment?.entity?.terminal_id || body?.data?.terminal_id || '').trim() || null;
      const secretTerminal = (
        await c.query(
          `SELECT id, webhook_secret_ciphertext AS "whCipher", webhook_secret_iv AS "whIv", webhook_secret_auth_tag AS "whTag"
           FROM pos_terminals
           WHERE property_id = $1 AND is_active = true
             AND (($2::text IS NOT NULL AND upper(terminal_id) = upper($2)) OR provider = $3)
             AND webhook_secret_ciphertext IS NOT NULL
           ORDER BY (CASE WHEN $2::text IS NOT NULL AND upper(terminal_id) = upper($2) THEN 0 ELSE 1 END), is_default DESC
           LIMIT 1`,
          [propertyId, rawTerminalId, provider],
        )
      ).rows[0];

      if (secretTerminal?.whCipher) {
        const secret = decryptSensitiveField(secretTerminal.whCipher, secretTerminal.whIv, secretTerminal.whTag);
        if (secret) {
          const rawPayload = req.rawBody ?? JSON.stringify(body ?? {});
          const validSig = verifyVendorWebhookHmac({ rawBody: rawPayload, headers, secret });
          if (!validSig) {
            throw new UnauthorizedException({
              code: 'INVALID_WEBHOOK_SIGNATURE',
              message: `HMAC signature verification failed for provider "${provider}".`,
            });
          }
        }
      }

      // Normalize common fields across Razorpay, Paytm, PhonePe, Pine Labs, BharatPe, Cashfree
      const paymentEntity = body?.payload?.payment?.entity || body?.data || body || {};
      const rawAmount =
        paymentEntity.amount_in_paise !== undefined
          ? Number(paymentEntity.amount_in_paise) / 100
          : Number(
              paymentEntity.amount ??
                body?.amount ??
                body?.txnAmount ??
                (body?.payload?.payment?.entity?.amount ? Number(body.payload.payment.entity.amount) / 100 : 0),
            );

      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Webhook payload missing valid positive amount' });
      }

      const amount = Math.round(rawAmount * 100) / 100;
      const utrOrRrn = String(
        paymentEntity.rrn ||
          paymentEntity.utr ||
          paymentEntity.acquirer_data?.rrn ||
          paymentEntity.acquirer_data?.upi_transaction_id ||
          body?.rrn ||
          body?.utr ||
          body?.bankRefNo ||
          body?.transactionId ||
          `WH-${Date.now()}`,
      ).slice(0, 100);

      const terminalCode = String(body?.terminalId || paymentEntity.terminal_id || '').trim() || null;
      const externalRef = String(
        body?.externalRef || body?.orderId || body?.referenceId || paymentEntity.notes?.externalRef || '',
      ).trim() || null;
      const explicitFolioId = String(body?.folioId || paymentEntity.notes?.folioId || '').trim() || null;
      const payerVpa = String(paymentEntity.vpa || body?.payerVpa || '').trim() || null;
      const payerName = String(paymentEntity.payerName || body?.payerName || payerVpa || '').trim() || null;
      const method = provider.includes('qr') || payerVpa ? 'qr_box' : 'pos_machine';

      const terminalRow = terminalCode
        ? (
            await c.query(
              `SELECT id FROM pos_terminals WHERE property_id = $1 AND upper(terminal_id) = upper($2) LIMIT 1`,
              [propertyId, terminalCode],
            )
          ).rows[0]
        : null;

      // 1. Check if this matches a pending Payment Intent (Pushed by PMS)
      const intent = externalRef
        ? (
            await c.query(
              `SELECT id, folio_id AS "folioId", billing_group_id AS "billingGroupId", payer_name AS "payerName"
               FROM payment_intents
               WHERE property_id = $1 AND external_ref = $2 AND status = 'pending'
               LIMIT 1 FOR UPDATE`,
              [propertyId, externalRef],
            )
          ).rows[0]
        : null;

      const resolvedFolioId = intent?.folioId || explicitFolioId;

      if (resolvedFolioId) {
        const folio = (
          await c.query(
            `SELECT id, total::float8, status FROM reservation_folios WHERE id = $1 AND property_id = $2 FOR UPDATE`,
            [resolvedFolioId, propertyId],
          )
        ).rows[0];

        if (folio && folio.status !== 'void') {
          const payment = (
            await c.query(
              `INSERT INTO folio_payments (
                 tenant_id, property_id, folio_id, amount, method, reference,
                 payer_name, status, pos_terminal_id, bank_rrn, gateway_provider, payment_intent_id, notes
               )
               VALUES ($1, $2, $3, $4, $5, $6, $7, 'captured', $8, $6, $9, $10, $11)
               RETURNING id, amount::float8, method, reference, created_at AS "createdAt"`,
              [
                tenantId,
                propertyId,
                folio.id,
                amount,
                method,
                utrOrRrn,
                intent?.payerName || payerName || null,
                terminalRow?.id ?? null,
                provider,
                intent?.id ?? null,
                `Auto-settled via ${provider} webhook${payerVpa ? ` (${payerVpa})` : ''}`,
              ],
            )
          ).rows[0];

          if (intent) {
            await c.query(
              `UPDATE payment_intents
               SET status = 'captured', gateway_rrn = $2, captured_at = now(), updated_at = now(), raw_response = $3
               WHERE id = $1`,
              [intent.id, utrOrRrn, JSON.stringify(body ?? {})],
            );
          }

          const paidRow = (
            await c.query(
              `SELECT coalesce(sum(amount), 0)::float8 AS paid FROM folio_payments WHERE folio_id = $1 AND status = 'captured'`,
              [folio.id],
            )
          ).rows[0];
          const paid = Number(paidRow.paid);
          const nextStatus = paid >= folio.total ? 'paid' : paid > 0 ? 'part_paid' : folio.status;
          await c.query(`UPDATE reservation_folios SET status = $2, updated_at = now() WHERE id = $1`, [
            folio.id,
            nextStatus,
          ]);

          const balanceDue = Math.max(0, Math.round((folio.total - paid) * 100) / 100);
          this.paymentEvents.emitPayment({
            tenantId,
            propertyId,
            folioId: folio.id,
            paymentId: payment.id,
            amount,
            method,
            reference: utrOrRrn,
            balanceDue,
            payerName: intent?.payerName || payerName || undefined,
            timestamp: new Date().toISOString(),
          });

          this.logger.log(`Auto-settled folio ${folio.id} via ${provider} webhook (${amount})`);
          return { received: true, matched: true, folioId: folio.id, paymentId: payment.id, balanceDue };
        }
      }

      // 2. Standalone Counter QR Box / Unmatched Machine Receipt -> Store in Unclaimed Receipts Inbox
      const receipt = (
        await c.query(
          `INSERT INTO unmatched_payment_receipts (
             tenant_id, property_id, provider, pos_terminal_id, terminal_id_code,
             method, amount, utr_or_rrn, payer_vpa, payer_name, status, raw_payload
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'unclaimed', $11)
           RETURNING id, amount::float8, provider, utr_or_rrn AS "utrOrRrn", payer_name AS "payerName", received_at AS "receivedAt"`,
          [
            tenantId,
            propertyId,
            provider,
            terminalRow?.id ?? null,
            terminalCode,
            method,
            amount,
            utrOrRrn,
            payerVpa,
            payerName,
            JSON.stringify(body ?? {}),
          ],
        )
      ).rows[0];

      this.logger.log(`Captured standalone unclaimed ${provider} receipt ${receipt.id} (${amount}) for property ${propertyId}`);
      return { received: true, matched: false, receiptId: receipt.id, status: 'unclaimed' };
    });
  }
}
