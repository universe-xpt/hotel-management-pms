import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  ForbiddenException,
  Sse,
  MessageEvent,
} from '@nestjs/common';
import { Observable, interval, merge } from 'rxjs';
import { map, filter } from 'rxjs/operators';
import {
  CollectFolioPaymentInput,
  CollectSplitPaymentInput,
  CreateCorporateAccountInput,
  FEATURES,
  IssueTaxInvoiceInput,
  PERMISSIONS,
  PostFolioChargeInput,
  UpdateUpiSettingsInput,
  collectFolioPaymentSchema,
  collectSplitPaymentSchema,
  createCorporateAccountSchema,
  issueTaxInvoiceSchema,
  postFolioChargeSchema,
  updateUpiSettingsSchema,
} from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { RequireFeature } from '../entitlements/require-feature';
import { calculateGstTax, validateGstin } from './tax-calculator';
import { createHash, randomUUID } from 'node:crypto';
import { InvoiceSequenceService } from './invoice-sequence.service';
import { PaymentEventsService } from './payment-events.service';

@Controller('hotel')
@RequireFeature(FEATURES.HOTEL_BILLING)
export class BillingController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly invoiceSequence: InvoiceSequenceService,
    private readonly paymentEvents: PaymentEventsService,
  ) {}

  @Get('folios/reservation/:reservationId')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async getReservationFolio(
    @CurrentUser() user: AuthUser,
    @Param('reservationId', ParseUUIDPipe) reservationId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const reservation = (
        await c.query(
          `SELECT r.id, r.status, r.total_amount AS "totalAmount", r.check_in AS "checkIn", r.check_out AS "checkOut",
                  r.billing_group_id AS "billingGroupId", bg.name AS "billingGroupName",
                  ro.number AS "roomNumber", p.full_name AS "guestName", p.phone AS "guestPhone", p.email AS "guestEmail"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           LEFT JOIN billing_groups bg ON bg.id = r.billing_group_id
           WHERE r.id = $1`,
          [reservationId],
        )
      ).rows[0];

      if (!reservation) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Reservation not found' });
      }

      const folio = (
        await c.query(
          `SELECT id, status, currency, subtotal::float8, tax_total::float8 AS "taxTotal",
                  discount_total::float8 AS "discountTotal", total::float8, created_at AS "createdAt"
           FROM reservation_folios
           WHERE reservation_id = $1`,
          [reservationId],
        )
      ).rows[0];

      if (!folio) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found for this reservation' });
      }

      const items = (
        await c.query(
          `SELECT id, description, quantity::float8, unit_price::float8 AS "unitPrice",
                  tax_rate::float8 AS "taxRate", line_total::float8 AS "lineTotal",
                  tax_category_code AS "taxCategoryCode", hsn_sac AS "hsnSac",
                  cgst_amount::float8 AS "cgstAmount", sgst_amount::float8 AS "sgstAmount",
                  igst_amount::float8 AS "igstAmount", is_interstate AS "isInterstate",
                  created_at AS "createdAt"
           FROM folio_items
           WHERE folio_id = $1
           ORDER BY created_at ASC`,
          [folio.id],
        )
      ).rows;

      const payments = (
        await c.query(
          `SELECT fp.id, fp.amount::float8, fp.method, fp.reference, fp.status, fp.pan_number AS "panNumber",
                  fp.notes, fp.card_brand AS "cardBrand", fp.card_last_four AS "cardLastFour",
                  fp.bank_rrn AS "bankRrn", fp.auth_code AS "authCode", fp.pos_slip_data AS "posSlipData",
                  fp.created_at AS "createdAt",
                  coalesce(fp.payer_name, p.full_name) AS "payerName",
                  fp.payer_phone AS "payerPhone",
                  fp.payment_batch_id AS "paymentBatchId",
                  fp.gateway_provider AS "gatewayProvider",
                  ca.company_name AS "corporateCompanyName",
                  pt.name AS "posTerminalName", pt.terminal_id AS "posTerminalIdCode"
           FROM folio_payments fp
           LEFT JOIN guests g ON g.id = fp.payer_guest_id
           LEFT JOIN parties p ON p.id = g.party_id
           LEFT JOIN corporate_accounts ca ON ca.id = fp.corporate_account_id
           LEFT JOIN pos_terminals pt ON pt.id = fp.pos_terminal_id
           WHERE fp.folio_id = $1
           ORDER BY fp.created_at ASC`,
          [folio.id],
        )
      ).rows;

      const invoices = (
        await c.query(
          `SELECT id, invoice_number AS "invoiceNumber", financial_year AS "financialYear",
                  invoice_type AS "invoiceType", hotel_gstin AS "hotelGstin", guest_gstin AS "guestGstin",
                  guest_company_name AS "guestCompanyName", place_of_supply_state_code AS "placeOfSupplyStateCode",
                  is_interstate AS "isInterstate", total_taxable_amount::float8 AS "totalTaxableAmount",
                  cgst_amount::float8 AS "cgstAmount", sgst_amount::float8 AS "sgstAmount",
                  igst_amount::float8 AS "igstAmount", grand_total::float8 AS "grandTotal",
                  irn_status AS "irnStatus", irn_hash AS "irnHash", signed_qr_code AS "signedQrCode",
                  issued_at AS "issuedAt"
           FROM tax_invoices
           WHERE folio_id = $1
           ORDER BY issued_at DESC`,
          [folio.id],
        )
      ).rows;

      const property = (
        await c.query(
          `SELECT name, gstin, upi_id AS "upiId", upi_merchant_name AS "upiMerchantName",
                  payment_webhook_key AS "paymentWebhookKey"
           FROM properties WHERE id = $1`,
          [user.propertyId],
        )
      ).rows[0];

      const posTerminals = (
        await c.query(
          `SELECT id, name, terminal_id AS "terminalId", merchant_id AS "merchantId",
                  provider, connection_type AS "connectionType", ip_address AS "ipAddress",
                  port, is_default AS "isDefault", live_mode AS "liveMode", status
           FROM pos_terminals
           WHERE is_active = true
           ORDER BY is_default DESC, created_at ASC`,
        )
      ).rows;

      const unclaimedReceipts = (
        await c.query(
          `SELECT id, provider, terminal_id_code AS "terminalIdCode", method,
                  amount::float8, utr_or_rrn AS "utrOrRrn", payer_vpa AS "payerVpa",
                  payer_name AS "payerName", received_at AS "receivedAt"
           FROM unmatched_payment_receipts
           WHERE property_id = $1 AND status = 'unclaimed'
           ORDER BY received_at DESC
           LIMIT 20`,
          [user.propertyId],
        )
      ).rows;

      const paidTotal = payments
        .filter((p) => p.status === 'captured')
        .reduce((sum, p) => sum + Number(p.amount), 0);
      const balanceDue = Math.max(0, Math.round((Number(folio.total) - paidTotal) * 100) / 100);

      return {
        reservation,
        folio: {
          ...folio,
          items,
          payments,
          invoices,
          paidTotal,
          balanceDue,
        },
        property: {
          name: property?.name ?? 'Hotel',
          gstin: property?.gstin ?? null,
          upiId: property?.upiId ?? null,
          upiMerchantName: property?.upiMerchantName ?? property?.name ?? 'Hotel',
        },
        posTerminals,
        unclaimedReceipts,
        webhookConfig: {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          webhookKey: property?.paymentWebhookKey ?? null,
        },
      };
    });
  }

  @Get('upi-settings')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async getUpiSettings(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const property = (
        await c.query(
          `SELECT id, name, upi_id AS "upiId", upi_merchant_name AS "upiMerchantName",
                  payment_webhook_key AS "paymentWebhookKey"
           FROM properties WHERE id = $1`,
          [user.propertyId],
        )
      ).rows[0];

      if (!property) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Property not found' });
      }

      return {
        tenantId: user.tenantId,
        propertyId: property.id,
        propertyName: property.name,
        upiId: property.upiId ?? '',
        upiMerchantName: property.upiMerchantName || property.name,
        paymentWebhookKey: property.paymentWebhookKey ?? null,
        isOwner: user.role === 'owner',
      };
    });
  }

  @Patch('upi-settings')
  @RequirePermission(PERMISSIONS.PROPERTY_BANKING_MANAGE)
  async updateUpiSettings(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(updateUpiSettingsSchema)) body: UpdateUpiSettingsInput,
  ) {
    // Hard role enforcement: ONLY the hotel owner can modify the receiver UPI ID.
    // Managers, receptionists, frontdesk, housekeeping are strictly prohibited.
    if (user.role !== 'owner') {
      throw new ForbiddenException({
        code: 'OWNER_ONLY_BANKING',
        message: 'Only the property owner has the authority to configure or change the receiver UPI ID. Managers, receptionists, and front desk staff are strictly restricted to prevent unauthorized diversion of funds.',
      });
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = (
        await c.query(
          `SELECT id, name, upi_id AS "upiId", upi_merchant_name AS "upiMerchantName"
           FROM properties WHERE id = $1`,
          [user.propertyId],
        )
      ).rows[0];

      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Property not found' });
      }

      const cleanUpi = body.upiId.toLowerCase().trim();
      const merchantName = body.upiMerchantName?.trim() || existing.name;

      await c.query(
        `UPDATE properties
         SET upi_id = $1, upi_merchant_name = $2
         WHERE id = $3 AND tenant_id = $4`,
        [cleanUpi, merchantName, user.propertyId, user.tenantId],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'property.upi_receiver.update',
        entity: 'property',
        entityId: user.propertyId ?? '',
        meta: {
          previousUpiId: existing.upiId,
          newUpiId: cleanUpi,
          merchantName,
        },
      });

      return {
        propertyId: existing.id,
        propertyName: existing.name,
        upiId: cleanUpi,
        upiMerchantName: merchantName,
        message: `Receiver UPI ID updated to ${cleanUpi}. All guest QR cashiering will now settle directly into this account.`,
      };
    });
  }

  @Post('folios/:folioId/charges')
  @RequirePermission(PERMISSIONS.BILLING_CHARGE_POST)
  async postCharge(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Body(new ZodPipe(postFolioChargeSchema)) b: PostFolioChargeInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(`SELECT id, reservation_id, status FROM reservation_folios WHERE id = $1 FOR UPDATE`, [folioId])
      ).rows[0];

      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') {
        throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Cannot add charges to a void folio' });
      }

      const tax = calculateGstTax(b.category, b.unitPrice, b.quantity, b.isInterstate);

      const item = (
        await c.query(
          `INSERT INTO folio_items (
             tenant_id, folio_id, description, quantity, unit_price, tax_rate, line_total,
             tax_category_code, hsn_sac, cgst_amount, sgst_amount, igst_amount, is_interstate
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING id, description, quantity::float8, unit_price::float8 AS "unitPrice", line_total::float8 AS "lineTotal"`,
          [
            user.tenantId,
            folioId,
            b.description,
            b.quantity,
            b.unitPrice,
            tax.cgstRate + tax.sgstRate + tax.igstRate,
            tax.lineTotal,
            tax.categoryCode,
            tax.hsnSac,
            tax.cgstAmount,
            tax.sgstAmount,
            tax.igstAmount,
            b.isInterstate,
          ],
        )
      ).rows[0];

      // Update folio summary totals
      const totals = (
        await c.query(
          `SELECT coalesce(sum(quantity * unit_price), 0)::numeric(12,2) AS subtotal,
                  coalesce(sum(cgst_amount + sgst_amount + igst_amount), 0)::numeric(12,2) AS tax_total,
                  coalesce(sum(line_total), 0)::numeric(12,2) AS total
           FROM folio_items WHERE folio_id = $1`,
          [folioId],
        )
      ).rows[0];

      await c.query(
        `UPDATE reservation_folios
         SET subtotal = $2, tax_total = $3, total = $4, updated_at = now()
         WHERE id = $1`,
        [folioId, totals.subtotal, totals.tax_total, totals.total],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'folio.charge.post',
        entity: 'folio',
        entityId: folioId,
        meta: { description: b.description, lineTotal: tax.lineTotal, category: b.category },
      });

      return item;
    });
  }

  @Post('folios/:folioId/items/:itemId/reverse-and-repost')
  @RequirePermission(PERMISSIONS.BILLING_CHARGE_POST)
  async reverseAndRepostItem(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: { reason: string; correctedUnitPrice?: number; correctedDescription?: string },
  ) {
    if (!body?.reason?.trim()) {
      throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'A valid audit reason is required for a charge reversal' });
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(`SELECT id, reservation_id, status FROM reservation_folios WHERE id = $1 FOR UPDATE`, [folioId])
      ).rows[0];

      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') {
        throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Cannot modify a void folio' });
      }

      // Statutory Integrity: Once a tax invoice is issued, folio items cannot be silently mutated.
      // Any price reduction or reversal MUST be processed via a formal Credit Note (Section 34 CGST Act).
      const issuedInvoice = (
        await c.query(
          `SELECT id, invoice_number AS "invoiceNumber" FROM tax_invoices WHERE tenant_id = $1 AND property_id = $2 AND folio_id = $3 AND invoice_type IN ('B2C', 'B2B')`,
          [user.tenantId, user.propertyId, folioId],
        )
      ).rows[0];
      if (issuedInvoice) {
        throw new BadRequestException({
          code: 'INVOICE_ALREADY_ISSUED',
          message: `Tax Invoice ${issuedInvoice.invoiceNumber} has already been issued for this folio. Under Section 34 of the CGST Act, post-issuance corrections cannot mutate folio history directly; an official Credit Note must be issued.`,
        });
      }

      const origItem = (
        await c.query(
          `SELECT id, tenant_id, property_id, folio_id, reservation_id, room_id, business_date, charge_type, status,
                  description, quantity, unit_price, tax_rate, line_total, tax_category_code, hsn_sac,
                  cgst_amount, sgst_amount, igst_amount, is_interstate
           FROM folio_items
           WHERE id = $1 AND folio_id = $2 FOR UPDATE`,
          [itemId, folioId],
        )
      ).rows[0];

      if (!origItem) {
        throw new NotFoundException({ code: 'ITEM_NOT_FOUND', message: 'Folio line item not found' });
      }
      if (origItem.status !== 'posted') {
        throw new BadRequestException({ code: 'ALREADY_REVERSED', message: 'Item has already been reversed or is a reversal entry' });
      }

      // 1. Mark original item as reversed
      await c.query(`UPDATE folio_items SET status = 'reversed' WHERE id = $1`, [origItem.id]);

      // 2. Insert explicit offsetting reversal entry (negative line total)
      const reversalItem = (
        await c.query(
          `INSERT INTO folio_items (
             tenant_id, property_id, folio_id, reservation_id, room_id, business_date, charge_type, status, source_line_id,
             description, quantity, unit_price, tax_rate, line_total, tax_category_code, hsn_sac,
             cgst_amount, sgst_amount, igst_amount, is_interstate
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'reversal', $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
           RETURNING id, description, line_total::float8 AS "lineTotal"`,
          [
            user.tenantId,
            user.propertyId,
            folioId,
            origItem.reservation_id,
            origItem.room_id,
            origItem.business_date,
            origItem.charge_type,
            origItem.id,
            `Reversal: ${origItem.description} (Reason: ${body.reason.trim()})`,
            origItem.quantity,
            -Number(origItem.unit_price),
            origItem.tax_rate,
            -Number(origItem.line_total),
            origItem.tax_category_code,
            origItem.hsn_sac,
            -Number(origItem.cgst_amount),
            -Number(origItem.sgst_amount),
            -Number(origItem.igst_amount),
            origItem.is_interstate,
          ],
        )
      ).rows[0];

      // 3. If a corrected unit price is provided, insert new active posted item
      let repostedItem = null;
      if (body.correctedUnitPrice !== undefined && body.correctedUnitPrice >= 0) {
        const newRate = Number(body.correctedUnitPrice);
        const tax = calculateGstTax(
          origItem.tax_category_code || 'ACCOMMODATION',
          newRate,
          Number(origItem.quantity) || 1,
          origItem.is_interstate,
        );

        repostedItem = (
          await c.query(
            `INSERT INTO folio_items (
               tenant_id, property_id, folio_id, reservation_id, room_id, business_date, charge_type, status, source_line_id,
               description, quantity, unit_price, tax_rate, line_total, tax_category_code, hsn_sac,
               cgst_amount, sgst_amount, igst_amount, is_interstate
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'posted', $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
             RETURNING id, description, unit_price::float8 AS "unitPrice", line_total::float8 AS "lineTotal"`,
            [
              user.tenantId,
              user.propertyId,
              folioId,
              origItem.reservation_id,
              origItem.room_id,
              origItem.business_date,
              origItem.charge_type,
              origItem.id,
              body.correctedDescription?.trim() || `${origItem.description} (Corrected)`,
              origItem.quantity,
              newRate,
              tax.cgstRate + tax.sgstRate + tax.igstRate,
              tax.lineTotal,
              tax.categoryCode,
              tax.hsnSac,
              tax.cgstAmount,
              tax.sgstAmount,
              tax.igstAmount,
              origItem.is_interstate,
            ],
          )
        ).rows[0];
      }

      // 4. Update folio summary totals
      const totals = (
        await c.query(
          `SELECT coalesce(sum(quantity * unit_price), 0)::numeric(12,2) AS subtotal,
                  coalesce(sum(cgst_amount + sgst_amount + igst_amount), 0)::numeric(12,2) AS tax_total,
                  coalesce(sum(line_total), 0)::numeric(12,2) AS total
           FROM folio_items WHERE folio_id = $1`,
          [folioId],
        )
      ).rows[0];

      await c.query(
        `UPDATE reservation_folios
         SET subtotal = $2, tax_total = $3, total = $4, updated_at = now()
         WHERE id = $1`,
        [folioId, totals.subtotal, totals.tax_total, totals.total],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'folio.charge.reversal_repost',
        entity: 'folio',
        entityId: folioId,
        meta: {
          originalItemId: itemId,
          reversalItemId: reversalItem.id,
          repostedItemId: repostedItem?.id || null,
          reason: body.reason,
          originalAmount: Number(origItem.line_total),
          correctedAmount: repostedItem ? repostedItem.lineTotal : 0,
        },
      });

      return {
        success: true,
        reversal: reversalItem,
        repost: repostedItem,
        newFolioTotals: totals,
      };
    });
  }

  @Post('folios/:folioId/payments')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async collectPayment(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Body(new ZodPipe(collectFolioPaymentSchema)) b: CollectFolioPaymentInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(`SELECT id, reservation_id, total, status FROM reservation_folios WHERE id = $1 FOR UPDATE`, [
          folioId,
        ])
      ).rows[0];

      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') {
        throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Cannot record payment on a void folio' });
      }

      // Check Section 269ST & Rule 114B
      if (b.method === 'cash') {
        if (b.amount >= 200_000) {
          throw new BadRequestException({
            code: 'CASH_LIMIT_EXCEEDED',
            message: 'Under Section 269ST, single cash payments of ₹2,00,000 or more are prohibited by Indian law.',
          });
        }
        if (b.amount > 50_000 && !b.panNumber) {
          throw new BadRequestException({
            code: 'PAN_REQUIRED',
            message: 'Under Rule 114B of the Income Tax Act, cash payments exceeding ₹50,000 require a valid PAN card.',
          });
        }
      }

      if (b.method === 'corporate_ledger') {
        const ent = await this.entitlements.resolve(user.tenantId, user.propertyId);
        if (!ent.features[FEATURES.HOTEL_CORPORATE_LEDGER]) {
          throw new ForbiddenException({
            code: 'FEATURE_NOT_IN_PLAN',
            feature: FEATURES.HOTEL_CORPORATE_LEDGER,
            message: 'Direct billing to Corporate City Ledger requires the Enterprise Chain Edition. Upgrade your plan to use this feature.',
          });
        }

        const corp = (
          await c.query(
            `SELECT id, company_name, credit_limit, current_balance FROM corporate_accounts WHERE id = $1`,
            [b.corporateAccountId],
          )
        ).rows[0];
        if (!corp) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Corporate company account not found' });

        const newBalance = Number(corp.current_balance) + Number(b.amount);
        if (corp.credit_limit > 0 && newBalance > Number(corp.credit_limit)) {
          throw new BadRequestException({
            code: 'CREDIT_LIMIT_EXCEEDED',
            message: `Payment exceeds corporate credit limit (Limit: ₹${corp.credit_limit}, Current: ₹${corp.current_balance}).`,
          });
        }

        await c.query(`UPDATE corporate_accounts SET current_balance = current_balance + $2 WHERE id = $1`, [
          b.corporateAccountId,
          b.amount,
        ]);
      }

      const payment = (
        await c.query(
          `INSERT INTO folio_payments (
             tenant_id, property_id, folio_id, amount, method, reference, payer_guest_id,
             payer_name, payer_phone, corporate_account_id,
             pan_number, notes, status, received_by, gateway_provider, payment_intent_id,
             pos_terminal_id, card_brand, card_last_four, bank_rrn, auth_code, pos_slip_data
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'captured', $13, $14, $15, $16, $17, $18, $19, $20, $21)
           RETURNING id, amount::float8, method, reference, status, pan_number AS "panNumber",
                     payer_name AS "payerName", card_brand AS "cardBrand", card_last_four AS "cardLastFour",
                     bank_rrn AS "bankRrn", auth_code AS "authCode", pos_slip_data AS "posSlipData",
                     created_at AS "createdAt"`,
          [
            user.tenantId,
            user.propertyId,
            folioId,
            b.amount,
            b.method,
            b.reference ?? b.bankRrn ?? null,
            b.payerGuestId ?? null,
            b.payerName ?? null,
            b.payerPhone ?? null,
            b.corporateAccountId ?? null,
            b.panNumber ?? null,
            b.notes ?? null,
            user.id,
            b.gatewayProvider ?? null,
            b.paymentIntentId ?? null,
            b.posTerminalId ?? null,
            b.cardBrand ?? null,
            b.cardLastFour ?? null,
            b.bankRrn ?? null,
            b.authCode ?? null,
            b.posSlipData ? JSON.stringify(b.posSlipData) : '{}',
          ],
        )
      ).rows[0];

      // Update folio status
      const paidResult = (
        await c.query(`SELECT coalesce(sum(amount), 0)::float8 AS paid FROM folio_payments WHERE folio_id = $1 AND status = 'captured'`, [
          folioId,
        ])
      ).rows[0];
      const paid = Number(paidResult.paid);
      const total = Number(folio.total);

      const nextStatus = paid >= total ? 'paid' : paid > 0 ? 'part_paid' : folio.status;
      await c.query(`UPDATE reservation_folios SET status = $2, updated_at = now() WHERE id = $1`, [
        folioId,
        nextStatus,
      ]);

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'folio.payment.collect',
        entity: 'folio',
        entityId: folioId,
        meta: { amount: b.amount, method: b.method, nextStatus },
      });

      const currentBalanceDue = Math.max(0, Math.round((total - paid) * 100) / 100);
      this.paymentEvents.emitPayment({
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        folioId,
        paymentId: payment.id,
        amount: Number(payment.amount),
        method: payment.method,
        reference: payment.reference || undefined,
        balanceDue: currentBalanceDue,
        payerName: payment.payerName || undefined,
        timestamp: new Date().toISOString(),
      });

      return payment;
    });
  }

  @Post('folios/:folioId/split-payment')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async collectSplitPayment(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Body(new ZodPipe(collectSplitPaymentSchema)) b: CollectSplitPaymentInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(`SELECT id, reservation_id, total, status FROM reservation_folios WHERE id = $1 FOR UPDATE`, [
          folioId,
        ])
      ).rows[0];
      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') {
        throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Cannot record payment on a void folio' });
      }

      const paymentBatchId = randomUUID();
      const recorded: any[] = [];

      for (const tender of b.tenders) {
        if (tender.method === 'cash') {
          if (tender.amount >= 200_000) {
            throw new BadRequestException({
              code: 'CASH_LIMIT_EXCEEDED',
              message: 'Under Section 269ST, single cash payments of ₹2,00,000 or more are prohibited.',
            });
          }
          if (tender.amount > 50_000 && !tender.panNumber) {
            throw new BadRequestException({
              code: 'PAN_REQUIRED',
              message: 'Under Rule 114B, cash payments over ₹50,000 require PAN card.',
            });
          }
        }
        if (tender.method === 'corporate_ledger') {
          const ent = await this.entitlements.resolve(user.tenantId, user.propertyId);
          if (!ent.features[FEATURES.HOTEL_CORPORATE_LEDGER]) {
            throw new ForbiddenException({
              code: 'FEATURE_NOT_IN_PLAN',
              feature: FEATURES.HOTEL_CORPORATE_LEDGER,
              message: 'Corporate City Ledger requires Enterprise edition.',
            });
          }
          const corp = (
            await c.query(`SELECT id, credit_limit, current_balance FROM corporate_accounts WHERE id = $1 FOR UPDATE`, [
              tender.corporateAccountId,
            ])
          ).rows[0];
          if (!corp) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Corporate account not found' });
          if (corp.credit_limit > 0 && Number(corp.current_balance) + Number(tender.amount) > Number(corp.credit_limit)) {
            throw new BadRequestException({ code: 'CREDIT_LIMIT_EXCEEDED', message: 'Corporate credit limit exceeded.' });
          }
          await c.query(`UPDATE corporate_accounts SET current_balance = current_balance + $2 WHERE id = $1`, [
            tender.corporateAccountId,
            tender.amount,
          ]);
        }

        const p = (
          await c.query(
            `INSERT INTO folio_payments (
               tenant_id, property_id, folio_id, amount, method, reference, payer_guest_id,
               payer_name, payer_phone, corporate_account_id, pan_number, notes,
               status, received_by, payment_batch_id, gateway_provider, pos_terminal_id
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'captured', $13, $14, $15, $16)
             RETURNING id, amount::float8, method, reference, payer_name AS "payerName", created_at AS "createdAt"`,
            [
              user.tenantId,
              user.propertyId,
              folioId,
              tender.amount,
              tender.method,
              tender.reference ?? tender.bankRrn ?? null,
              tender.payerGuestId ?? null,
              tender.payerName ?? null,
              tender.payerPhone ?? null,
              tender.corporateAccountId ?? null,
              tender.panNumber ?? null,
              tender.notes ?? `Split-tender settlement`,
              user.id,
              paymentBatchId,
              tender.gatewayProvider ?? null,
              tender.posTerminalId ?? null,
            ],
          )
        ).rows[0];
        recorded.push(p);
      }

      const paidResult = (
        await c.query(`SELECT coalesce(sum(amount), 0)::float8 AS paid FROM folio_payments WHERE folio_id = $1 AND status = 'captured'`, [
          folioId,
        ])
      ).rows[0];
      const paid = Number(paidResult.paid);
      const total = Number(folio.total);
      const nextStatus = paid >= total ? 'paid' : paid > 0 ? 'part_paid' : folio.status;
      await c.query(`UPDATE reservation_folios SET status = $2, updated_at = now() WHERE id = $1`, [folioId, nextStatus]);

      const balanceDue = Math.max(0, Math.round((total - paid) * 100) / 100);
      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'folio.payment.split_collect',
        entity: 'folio',
        entityId: folioId,
        meta: { paymentBatchId, tenderCount: recorded.length, balanceDue },
      });

      const last = recorded[recorded.length - 1];
      if (last) {
        this.paymentEvents.emitPayment({
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          folioId,
          paymentId: last.id,
          amount: Number(last.amount),
          method: last.method,
          reference: last.reference || undefined,
          balanceDue,
          payerName: last.payerName || undefined,
          timestamp: new Date().toISOString(),
        });
      }

      return { success: true, paymentBatchId, payments: recorded, balanceDue };
    });
  }

  @Sse('folios/:folioId/payment-stream')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  paymentStream(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
  ): Observable<MessageEvent> {
    const events$ = this.paymentEvents.paymentEvents$.pipe(
      filter((e) => e.folioId === folioId && e.tenantId === user.tenantId),
      map((event) => ({ data: { type: 'PAYMENT_RECEIVED', ...event } } as MessageEvent)),
    );

    const heartbeat$ = interval(15000).pipe(
      map(() => ({ data: { type: 'HEARTBEAT', timestamp: new Date().toISOString() } } as MessageEvent)),
    );

    return merge(events$, heartbeat$);
  }

  @Get('folios/:folioId/payment-status')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async getPaymentStatus(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(`SELECT id, total::float8, status FROM reservation_folios WHERE id = $1`, [folioId])
      ).rows[0];
      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });

      const payments = (
        await c.query(
          `SELECT id, amount::float8, method, reference, status, created_at AS "createdAt"
           FROM folio_payments WHERE folio_id = $1 AND status = 'captured'
           ORDER BY created_at DESC`,
          [folioId],
        )
      ).rows;

      const paidTotal = payments.reduce((sum: number, p: any) => sum + Number(p.amount), 0);
      const balanceDue = Math.max(0, Math.round((Number(folio.total) - paidTotal) * 100) / 100);

      return {
        folioId,
        total: Number(folio.total),
        paidTotal,
        balanceDue,
        isSettled: balanceDue <= 0,
        latestPayment: payments[0] ?? null,
        paymentsCount: payments.length,
      };
    });
  }

  @Post('folios/:folioId/simulate-upi-webhook')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async simulateUpiWebhook(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Body() body: { amount?: number; utr?: string; vpa?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(`SELECT id, reservation_id, total, status FROM reservation_folios WHERE id = $1 FOR UPDATE`, [
          folioId,
        ])
      ).rows[0];

      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') {
        throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Cannot record payment on a void folio' });
      }

      const paidResult = (
        await c.query(`SELECT coalesce(sum(amount), 0)::float8 AS paid FROM folio_payments WHERE folio_id = $1 AND status = 'captured'`, [
          folioId,
        ])
      ).rows[0];
      const currentPaid = Number(paidResult.paid);
      const total = Number(folio.total);
      const remainingBalance = Math.max(0, Math.round((total - currentPaid) * 100) / 100);

      const payAmount = body.amount && body.amount > 0 ? body.amount : remainingBalance > 0 ? remainingBalance : 100;
      const utr = body.utr || `UPI/${new Date().getFullYear()}${(new Date().getMonth() + 1).toString().padStart(2, '0')}/${Math.floor(100000000 + Math.random() * 900000000)}/NPCI`;

      const payment = (
        await c.query(
          `INSERT INTO folio_payments (
             tenant_id, property_id, folio_id, amount, method, reference, status, notes
           )
           VALUES ($1, $2, $3, $4, 'upi', $5, 'captured', $6)
           RETURNING id, amount::float8, method, reference, status, created_at AS "createdAt"`,
          [
            user.tenantId,
            user.propertyId,
            folioId,
            payAmount,
            utr,
            `NPCI Live Instant Webhook Settlement (${body.vpa || 'Customer PhonePe/GPay'})`,
          ],
        )
      ).rows[0];

      const newPaid = currentPaid + payAmount;
      const nextStatus = newPaid >= total ? 'paid' : 'part_paid';
      await c.query(`UPDATE reservation_folios SET status = $2, updated_at = now() WHERE id = $1`, [
        folioId,
        nextStatus,
      ]);

      const balanceDue = Math.max(0, Math.round((total - newPaid) * 100) / 100);

      this.paymentEvents.emitPayment({
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        folioId,
        paymentId: payment.id,
        amount: payAmount,
        method: 'upi',
        reference: utr,
        balanceDue,
        timestamp: new Date().toISOString(),
      });

      return {
        success: true,
        payment,
        balanceDue,
        isSettled: balanceDue <= 0,
        message: `Instant UPI payment of ₹${payAmount} captured via simulated NPCI webhook.`,
      };
    });
  }

  @Get('payments/unclaimed')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async listUnclaimedReceipts(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) =>
      (
        await c.query(
          `SELECT id, provider, terminal_id_code AS "terminalIdCode", method,
                  amount::float8, utr_or_rrn AS "utrOrRrn", payer_vpa AS "payerVpa",
                  payer_name AS "payerName", received_at AS "receivedAt"
           FROM unmatched_payment_receipts
           WHERE property_id = $1 AND status = 'unclaimed'
           ORDER BY received_at DESC
           LIMIT 30`,
          [user.propertyId],
        )
      ).rows,
    );
  }

  @Post('payments/simulate-unclaimed-receipt')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async simulateUnclaimedReceipt(
    @CurrentUser() user: AuthUser,
    @Body() body: { amount?: number; provider?: string; payerName?: string },
  ) {
    const amount = Number(body?.amount) > 0 ? Math.round(Number(body.amount) * 100) / 100 : 3000;
    const provider = body?.provider?.trim() || 'paytm_edc';
    const utr = `QR/${Math.floor(100000000 + Math.random() * 900000000)}`;
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const receipt = (
        await c.query(
          `INSERT INTO unmatched_payment_receipts (
             tenant_id, property_id, provider, method, amount, utr_or_rrn, payer_vpa, payer_name, status
           )
           VALUES ($1, $2, $3, 'qr_box', $4, $5, 'guest@okaxis', $6, 'unclaimed')
           RETURNING id, provider, method, amount::float8, utr_or_rrn AS "utrOrRrn",
                     payer_name AS "payerName", received_at AS "receivedAt"`,
          [user.tenantId, user.propertyId, provider, amount, utr, body?.payerName?.trim() || 'Counter QR Customer'],
        )
      ).rows[0];
      return receipt;
    });
  }

  @Post('payments/unclaimed/:receiptId/claim-folio')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async claimReceiptToFolio(
    @CurrentUser() user: AuthUser,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
    @Body() body: { folioId: string; payerName?: string },
  ) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!body?.folioId || !uuidRe.test(String(body.folioId))) {
      throw new BadRequestException({ code: 'INVALID_FOLIO_ID', message: 'Valid folioId UUID is required' });
    }
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const receipt = (
        await c.query(
          `SELECT id, provider, pos_terminal_id AS "posTerminalId", method, amount::float8,
                  utr_or_rrn AS "utrOrRrn", payer_name AS "payerName", status
           FROM unmatched_payment_receipts
           WHERE id = $1 AND property_id = $2 FOR UPDATE`,
          [receiptId, user.propertyId],
        )
      ).rows[0];
      if (!receipt) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Incoming receipt not found' });
      if (receipt.status !== 'unclaimed') {
        throw new BadRequestException({ code: 'ALREADY_CLAIMED', message: 'Receipt has already been claimed or dismissed.' });
      }

      const folio = (
        await c.query(
          `SELECT id, total::float8, status
           FROM reservation_folios
           WHERE id = $1 AND tenant_id = $2 AND property_id = $3 FOR UPDATE`,
          [body.folioId, user.tenantId, user.propertyId],
        )
      ).rows[0];
      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Folio is void' });

      const payment = (
        await c.query(
          `INSERT INTO folio_payments (
             tenant_id, property_id, folio_id, amount, method, reference,
             payer_name, status, received_by, pos_terminal_id, gateway_provider, notes
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'captured', $8, $9, $10, $11)
           RETURNING id, amount::float8, method, reference, payer_name AS "payerName"`,
          [
            user.tenantId,
            user.propertyId,
            folio.id,
            receipt.amount,
            receipt.method || 'qr_box',
            receipt.utrOrRrn,
            body.payerName?.trim() || receipt.payerName || null,
            user.id,
            receipt.posTerminalId ?? null,
            receipt.provider,
            `Applied from Counter QR / Machine Receipt (${receipt.provider})`,
          ],
        )
      ).rows[0];

      await c.query(
        `UPDATE unmatched_payment_receipts
         SET status = 'claimed', claimed_folio_id = $2, claimed_by = $3, claimed_at = now()
         WHERE id = $1`,
        [receiptId, folio.id, user.id],
      );

      const paidRow = (
        await c.query(`SELECT coalesce(sum(amount), 0)::float8 AS paid FROM folio_payments WHERE folio_id = $1 AND status = 'captured'`, [
          folio.id,
        ])
      ).rows[0];
      const paid = Number(paidRow.paid);
      const nextStatus = paid >= folio.total ? 'paid' : paid > 0 ? 'part_paid' : folio.status;
      await c.query(`UPDATE reservation_folios SET status = $2, updated_at = now() WHERE id = $1`, [
        folio.id,
        nextStatus,
      ]);

      const balanceDue = Math.max(0, Math.round((folio.total - paid) * 100) / 100);
      this.paymentEvents.emitPayment({
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        folioId: folio.id,
        paymentId: payment.id,
        amount: Number(payment.amount),
        method: payment.method,
        reference: payment.reference || undefined,
        balanceDue,
        payerName: payment.payerName || undefined,
        timestamp: new Date().toISOString(),
      });

      return { success: true, payment, balanceDue };
    });
  }

  @Post('payments/unclaimed/:receiptId/dismiss')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async dismissUnclaimedReceipt(
    @CurrentUser() user: AuthUser,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await c.query(
        `UPDATE unmatched_payment_receipts SET status = 'dismissed' WHERE id = $1 AND property_id = $2`,
        [receiptId, user.propertyId],
      );
      return { success: true };
    });
  }

  @Post('folios/:folioId/invoice')
  @RequirePermission(PERMISSIONS.BILLING_INVOICE_ISSUE)
  async issueInvoice(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Body(new ZodPipe(issueTaxInvoiceSchema)) b: IssueTaxInvoiceInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const folio = (
        await c.query(
          `SELECT f.id, f.reservation_id, f.subtotal, f.tax_total, f.total,
                  r.guest_id, p.full_name AS "guestName"
           FROM reservation_folios f
           JOIN reservations r ON r.id = f.reservation_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           WHERE f.id = $1 FOR UPDATE`,
          [folioId],
        )
      ).rows[0];

      if (!folio) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folio not found' });
      if (folio.status === 'void') {
        throw new BadRequestException({ code: 'FOLIO_VOID', message: 'Cannot issue an invoice for a void folio' });
      }
      if (Number(folio.total) <= 0) {
        throw new BadRequestException({ code: 'EMPTY_FOLIO', message: 'Cannot issue a tax invoice for an empty folio' });
      }

      const existingInv = (
        await c.query(
          `SELECT id, invoice_number AS "invoiceNumber" FROM tax_invoices WHERE tenant_id = $1 AND property_id = $2 AND folio_id = $3 AND invoice_type IN ('B2C', 'B2B')`,
          [user.tenantId, user.propertyId, folioId],
        )
      ).rows[0];
      if (existingInv) {
        throw new BadRequestException({
          code: 'INVOICE_ALREADY_EXISTS',
          message: `Tax Invoice ${existingInv.invoiceNumber} has already been issued for this folio.`,
        });
      }

      const now = new Date();

      // Generate next 16-character gapless sequential invoice number via row-level locking
      const { invoiceNumber, financialYear: fyFull } = await this.invoiceSequence.getNextInvoiceNumber(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        seriesType: 'TAX_INVOICE',
        propertyCode: 'GA',
        date: now,
      });

      // Sum tax breakdowns from folio items
      const taxes = (
        await c.query(
          `SELECT coalesce(sum(cgst_amount), 0)::numeric(12,2) AS cgst,
                  coalesce(sum(sgst_amount), 0)::numeric(12,2) AS sgst,
                  coalesce(sum(igst_amount), 0)::numeric(12,2) AS igst
           FROM folio_items WHERE folio_id = $1`,
          [folioId],
        )
      ).rows[0];

      // Generate E-Invoice mock IRN (64 hex characters) and signed QR code string
      const irnPayload = `${invoiceNumber}:${folio.total}:${b.guestGstin ?? 'B2C'}:${now.toISOString()}`;
      const irnHash = createHash('sha256').update(irnPayload).digest('hex');
      const signedQrCode = `IRN:${irnHash.slice(0, 16)}|GSTIN:27AAAAA0000A1Z5|INV:${invoiceNumber}|VAL:${folio.total}`;

      const invoice = (
        await c.query(
          `INSERT INTO tax_invoices (
             tenant_id, folio_id, reservation_id, invoice_number, financial_year, invoice_type,
             hotel_gstin, guest_gstin, guest_company_name, guest_name, place_of_supply_state_code,
             is_interstate, total_taxable_amount, cgst_amount, sgst_amount, igst_amount, grand_total,
             irn_hash, signed_qr_code, irn_status, issued_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, '27AAAAA0000A1Z5', $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'generated', $19)
           RETURNING id, invoice_number AS "invoiceNumber", financial_year AS "financialYear", invoice_type AS "invoiceType",
                     grand_total::float8 AS "grandTotal", irn_hash AS "irnHash", signed_qr_code AS "signedQrCode", issued_at AS "issuedAt"`,
          [
            user.tenantId,
            folioId,
            folio.reservation_id,
            invoiceNumber,
            fyFull,
            b.invoiceType,
            b.guestGstin ?? null,
            b.guestCompanyName ?? null,
            folio.guestName ?? 'Guest',
            b.placeOfSupplyStateCode,
            b.isInterstate,
            folio.subtotal,
            taxes.cgst,
            taxes.sgst,
            taxes.igst,
            folio.total,
            irnHash,
            signedQrCode,
            user.id,
          ],
        )
      ).rows[0];

      await c.query(`UPDATE reservation_folios SET status = 'issued', updated_at = now() WHERE id = $1`, [folioId]);

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'folio.invoice.issue',
        entity: 'tax_invoice',
        entityId: invoice.id,
        meta: { invoiceNumber, grandTotal: invoice.grandTotal, irnHash },
      });

      return invoice;
    });
  }

  @Post('folios/:folioId/credit-note')
  @RequirePermission(PERMISSIONS.BILLING_REFUND)
  async issueCreditNote(
    @CurrentUser() user: AuthUser,
    @Param('folioId', ParseUUIDPipe) folioId: string,
    @Body() b: { reason: string; amount: number; description?: string },
  ) {
    if (!b.reason?.trim()) {
      throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'A statutory reason is required to issue a Credit Note under Section 34 CGST Act' });
    }
    const cnAmount = Math.round(Number(b.amount) * 100) / 100;
    if (!Number.isFinite(cnAmount) || cnAmount <= 0) {
      throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Credit Note amount must be a finite value greater than zero' });
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const origInv = (
        await c.query(
          `SELECT id, invoice_number AS "invoiceNumber", financial_year AS "financialYear",
                  hotel_gstin AS "hotelGstin", guest_gstin AS "guestGstin",
                  guest_company_name AS "guestCompanyName", guest_name AS "guestName",
                  place_of_supply_state_code AS "placeOfSupplyStateCode", is_interstate AS "isInterstate",
                  reservation_id AS "reservationId", grand_total::float8 AS "grandTotal"
           FROM tax_invoices
           WHERE tenant_id = $1 AND property_id = $2 AND folio_id = $3 AND invoice_type IN ('B2C', 'B2B')
           ORDER BY issued_at DESC LIMIT 1 FOR UPDATE`,
          [user.tenantId, user.propertyId, folioId],
        )
      ).rows[0];

      if (!origInv) {
        throw new BadRequestException({
          code: 'NO_ISSUED_INVOICE',
          message: 'A Credit Note can only be issued against an existing issued Tax Invoice under Section 34 CGST Act.',
        });
      }

      const creditedRow = (
        await c.query(
          `SELECT coalesce(sum(grand_total), 0)::float8 AS "creditedTotal"
           FROM tax_invoices
           WHERE tenant_id = $1 AND property_id = $2 AND folio_id = $3 AND invoice_type = 'CREDIT_NOTE'`,
          [user.tenantId, user.propertyId, folioId],
        )
      ).rows[0];
      const remainingCreditable = Math.max(0, Math.round((Number(origInv.grandTotal) - Number(creditedRow?.creditedTotal || 0)) * 100) / 100);
      if (cnAmount > remainingCreditable + 0.01) {
        throw new BadRequestException({
          code: 'CREDIT_EXCEEDS_INVOICE',
          message: `Credit Note amount (${cnAmount}) exceeds remaining invoice balance (${remainingCreditable}).`,
        });
      }

      const now = new Date();
      // Generate next 16-character gapless sequential credit note number (Rule 46(b) / Section 34)
      const { invoiceNumber: cnNumber, financialYear: fyFull } = await this.invoiceSequence.getNextInvoiceNumber(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        seriesType: 'CREDIT_NOTE',
        gstin: origInv.hotelGstin,
        propertyCode: 'GA',
        date: now,
      });

      // Compute base and tax (assume standard tax rate proportion)
      const rate = 18; // default standard slab
      const taxable = Math.round((cnAmount / (1 + rate / 100)) * 100) / 100;
      const taxTotal = Math.round((cnAmount - taxable) * 100) / 100;
      const cgst = origInv.isInterstate ? 0 : Math.round((taxTotal / 2) * 100) / 100;
      const sgst = origInv.isInterstate ? 0 : taxTotal - cgst;
      const igst = origInv.isInterstate ? taxTotal : 0;

      const irnPayload = `${cnNumber}:${cnAmount}:${origInv.invoiceNumber}:${now.toISOString()}`;
      const irnHash = createHash('sha256').update(irnPayload).digest('hex');
      const signedQrCode = `CN:${cnNumber}|ORIG_INV:${origInv.invoiceNumber}|VAL:${cnAmount}`;

      const creditNote = (
        await c.query(
          `INSERT INTO tax_invoices (
             tenant_id, property_id, folio_id, reservation_id, invoice_number, financial_year, invoice_type,
             hotel_gstin, guest_gstin, guest_company_name, guest_name, place_of_supply_state_code,
             is_interstate, total_taxable_amount, cgst_amount, sgst_amount, igst_amount, grand_total,
             irn_hash, signed_qr_code, irn_status, issued_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, 'CREDIT_NOTE', $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'generated', $19)
           RETURNING id, invoice_number AS "invoiceNumber", financial_year AS "financialYear", invoice_type AS "invoiceType",
                     grand_total::float8 AS "grandTotal", issued_at AS "issuedAt"`,
          [
            user.tenantId,
            user.propertyId,
            folioId,
            origInv.reservationId,
            cnNumber,
            fyFull,
            origInv.hotelGstin,
            origInv.guestGstin,
            origInv.guestCompanyName,
            origInv.guestName,
            origInv.placeOfSupplyStateCode,
            origInv.isInterstate,
            taxable,
            cgst,
            sgst,
            igst,
            cnAmount,
            irnHash,
            signedQrCode,
            user.id,
          ],
        )
      ).rows[0];

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'folio.credit_note.issue',
        entity: 'tax_invoice',
        entityId: creditNote.id,
        meta: {
          creditNoteNumber: cnNumber,
          originalInvoiceNumber: origInv.invoiceNumber,
          amount: cnAmount,
          reason: b.reason.trim(),
        },
      });

      return {
        success: true,
        creditNote,
        originalInvoiceNumber: origInv.invoiceNumber,
        message: `Statutory Credit Note ${cnNumber} successfully issued against Invoice ${origInv.invoiceNumber}.`,
      };
    });
  }

  @Get('invoices/:invoiceId')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async getInvoice(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const inv = (
        await c.query(
          `SELECT i.id, i.invoice_number AS "invoiceNumber", i.financial_year AS "financialYear",
                  i.invoice_type AS "invoiceType", i.hotel_gstin AS "hotelGstin", i.guest_gstin AS "guestGstin",
                  i.guest_company_name AS "guestCompanyName", i.guest_name AS "guestName",
                  i.place_of_supply_state_code AS "placeOfSupplyStateCode", i.is_interstate AS "isInterstate",
                  i.total_taxable_amount::float8 AS "totalTaxableAmount",
                  i.cgst_amount::float8 AS "cgstAmount", i.sgst_amount::float8 AS "sgstAmount",
                  i.igst_amount::float8 AS "igstAmount", i.grand_total::float8 AS "grandTotal",
                  i.irn_hash AS "irnHash", i.signed_qr_code AS "signedQrCode", i.irn_status AS "irnStatus",
                  i.issued_at AS "issuedAt",
                  prop.name AS "propertyName", prop.currency
           FROM tax_invoices i
           JOIN properties prop ON prop.id = i.property_id
           WHERE i.id = $1`,
          [invoiceId],
        )
      ).rows[0];

      if (!inv) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invoice not found' });

      const items = (
        await c.query(
          `SELECT fi.description, fi.quantity::float8, fi.unit_price::float8 AS "unitPrice",
                  fi.line_total::float8 AS "lineTotal", fi.hsn_sac AS "hsnSac",
                  fi.cgst_amount::float8 AS "cgstAmount", fi.sgst_amount::float8 AS "sgstAmount",
                  fi.igst_amount::float8 AS "igstAmount"
           FROM folio_items fi
           JOIN tax_invoices ti ON ti.folio_id = fi.folio_id
           WHERE ti.id = $1
           ORDER BY fi.created_at ASC`,
          [invoiceId],
        )
      ).rows;

      return { ...inv, items };
    });
  }

  // --- Corporate Accounts ---
  @Get(['corporate-accounts', 'billing/corporate-accounts'])
  @RequireFeature(FEATURES.HOTEL_CORPORATE_LEDGER)
  @RequirePermission(PERMISSIONS.CORPORATE_ACCOUNT_MANAGE)
  async listCorporateAccounts(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return (
        await c.query(
          `SELECT id, company_name AS "companyName", gstin, pan_number AS "panNumber",
                  contact_person AS "contactPerson", contact_email AS "contactEmail", contact_phone AS "contactPhone",
                  credit_limit::float8 AS "creditLimit", current_balance::float8 AS "currentBalance",
                  credit_period_days AS "creditPeriodDays", is_active AS "isActive"
           FROM corporate_accounts
           WHERE tenant_id = $1 AND property_id = $2 AND is_active
           ORDER BY company_name ASC`,
          [user.tenantId, user.propertyId],
        )
      ).rows;
    });
  }

  @Post(['corporate-accounts', 'billing/corporate-accounts'])
  @RequireFeature(FEATURES.HOTEL_CORPORATE_LEDGER)
  @RequirePermission(PERMISSIONS.CORPORATE_ACCOUNT_MANAGE)
  async createCorporateAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createCorporateAccountSchema)) b: CreateCorporateAccountInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const row = (
        await c.query(
          `INSERT INTO corporate_accounts (
             tenant_id, property_id, company_name, gstin, pan_number, contact_person, contact_email,
             contact_phone, credit_limit, credit_period_days, billing_address
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING id, company_name AS "companyName", gstin, pan_number AS "panNumber",
                     credit_limit::float8 AS "creditLimit", current_balance::float8 AS "currentBalance"`,
          [
            user.tenantId,
            user.propertyId,
            b.companyName,
            b.gstin ?? null,
            b.panNumber ?? null,
            b.contactPerson ?? null,
            b.contactEmail ?? null,
            b.contactPhone ?? null,
            b.creditLimit,
            b.creditPeriodDays,
            JSON.stringify(b.billingAddress),
          ],
        )
      ).rows[0];

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'corporate_account.create',
        entity: 'corporate_account',
        entityId: row.id,
        meta: { companyName: b.companyName },
      });

      return row;
    });
  }
}
