import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Post,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  HOSPITALITY_PLAN_TIERS,
  SubmitSubscriptionProofInput,
  submitSubscriptionProofSchema,
  switchPlanSchema,
  SwitchPlanInput,
} from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, AuthUser } from '../common/current-user';
import { Public } from '../auth/public';
import { Roles } from '../common/roles';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { EntitlementsService } from './entitlements.service';

@Controller('entitlements')
export class EntitlementsController {
  constructor(
    private readonly entitlements: EntitlementsService,
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.entitlements.resolve(user.tenantId, user.propertyId);
  }

  @Get('plans')
  async plans(@CurrentUser() user: AuthUser) {
    const current = await this.entitlements.resolve(user.tenantId, user.propertyId);
    return {
      currentPlan: current.plan,
      tiers: HOSPITALITY_PLAN_TIERS,
    };
  }

  @Post('switch-plan')
  @Roles('owner')
  async switchPlan(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(switchPlanSchema)) body: SwitchPlanInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const tenantMeta = (
        await c.query(
          `select t.slug, u.email from tenants t join users u on u.tenant_id = t.id where t.id = $1 and u.id = $2`,
          [user.tenantId, user.id],
        )
      ).rows[0];
      const isPlatformHQ =
        tenantMeta?.slug === 'platform-hq' ||
        tenantMeta?.email === 'founder@antigravity-erp.com' ||
        tenantMeta?.email === 'ops@antigravity-erp.com';
      const allowDevFreeSwitch =
        process.env.NODE_ENV !== 'production' && process.env.ALLOW_FREE_PLAN_SWITCH === 'true';

      if (!isPlatformHQ && !allowDevFreeSwitch) {
        throw new ForbiddenException({
          code: 'PAYMENT_REQUIRED',
          message:
            'Direct free plan switching is disabled. Complete subscription checkout on this page or pay offline through Platform HQ.',
        });
      }

      // Validate plan exists in database catalogue
      const planRow = (
        await c.query(`select key, name from plans where key = $1`, [body.planKey])
      ).rows[0];

      if (!planRow) {
        throw new BadRequestException({
          code: 'INVALID_PLAN',
          message: `Plan '${body.planKey}' does not exist in catalogue`,
        });
      }

      // Read current plan for audit logging
      const currentSub = (
        await c.query(
          `select plan_key from property_subscriptions where tenant_id = $1 and property_id = $2`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];

      // Update property subscription
      await c.query(
        `update property_subscriptions
         set plan_key = $3, status = 'active'
         where tenant_id = $1 and property_id = $2`,
        [user.tenantId, user.propertyId, body.planKey],
      );

      // Audit log the tier change
      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'subscription.plan_switched',
        entity: 'property_subscription',
        entityId: user.propertyId,
        meta: {
          previousPlan: currentSub?.plan_key ?? null,
          newPlan: body.planKey,
        },
      });

      // Clear cached entitlements
      this.entitlements.invalidate(user.propertyId);

      const resolved = await this.entitlements.resolve(user.tenantId, user.propertyId);
      return {
        success: true,
        message: `Subscription successfully switched to ${planRow.name}`,
        plan: body.planKey,
        entitlements: resolved,
      };
    });
  }

  @Get('subscription-details')
  @Roles('owner')
  async subscriptionDetails(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // 1. Subscription
      const sub = (
        await c.query(
          `SELECT plan_key AS "planKey", status, trial_ends_at AS "trialEndsAt",
                  current_period_end AS "currentPeriodEnd", created_at AS "createdAt"
           FROM property_subscriptions
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0] || { planKey: 'starter', status: 'active', currentPeriodEnd: null };

      // 2. Tenant
      const tenant = (
        await c.query(
          `SELECT name, slug, contact_email AS "contactEmail", contact_phone AS "contactPhone", billing_cycle AS "billingCycle"
           FROM tenants
           WHERE id = $1`,
          [user.tenantId],
        )
      ).rows[0];

      // 3. Platform Subscription Invoices (SaaS Invoices + Proofs for this hotel)
      const colFlags = (
        await c.query(
          `SELECT
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'platform_subscription_invoices' AND column_name = 'reference_number') AS "hasRefCols",
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'platform_subscription_invoices' AND column_name = 'sold_by_name') AS "hasSellerCols",
             EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'platform_subscription_invoices' AND column_name = 'verification_source') AS "hasVerifyCols"`,
        )
      ).rows[0] || {};

      const invoices = (
        await c.query(
          `SELECT id, invoice_number AS "invoiceNumber", plan_key AS "planKey", amount::float8 as amount, currency,
                  status, billing_period_start AS "billingPeriodStart", billing_period_end AS "billingPeriodEnd",
                  paid_at AS "paidAt", payment_method AS "paymentMethod",
                  ${colFlags.hasRefCols ? 'reference_number AS "referenceNumber", notes,' : 'null::text AS "referenceNumber", null::text AS notes,'}
                  ${colFlags.hasSellerCols ? 'payer_notes AS "payerNotes", proof_image_data AS "proofImageData", sold_by_name AS "soldByName", verified_by_name AS "verifiedByName", verified_at AS "verifiedAt", rejection_reason AS "rejectionReason",' : 'null::text AS "payerNotes", null::text AS "proofImageData", null::text AS "soldByName", null::text AS "verifiedByName", null::timestamptz AS "verifiedAt", null::text AS "rejectionReason",'}
                  ${colFlags.hasVerifyCols ? 'verification_source AS "verificationSource", cash_handover_status AS "cashHandoverStatus",' : 'null::text AS "verificationSource", null::text AS "cashHandoverStatus",'}
                  created_at AS "createdAt"
           FROM platform_subscription_invoices
           WHERE tenant_id = $1
           ORDER BY created_at DESC
           LIMIT 24`,
          [user.tenantId],
        )
      ).rows;

      // 4. Usage Stats
      const roomsCountRes = await c.query(
        `SELECT count(*)::int AS count FROM rooms WHERE tenant_id = $1 AND property_id = $2`,
        [user.tenantId, user.propertyId],
      );
      const staffCountRes = await c.query(
        `SELECT count(*)::int AS count FROM property_users WHERE tenant_id = $1 AND property_id = $2`,
        [user.tenantId, user.propertyId],
      );

      const planConfig =
        HOSPITALITY_PLAN_TIERS.find((t) => t.key === sub.planKey) ||
        HOSPITALITY_PLAN_TIERS[0];

      return {
        subscription: sub,
        tenant,
        invoices,
        usage: {
          roomsCount: Number(roomsCountRes.rows[0]?.count ?? 0),
          staffCount: Number(staffCountRes.rows[0]?.count ?? 0),
          maxRooms: planConfig.maxRooms,
          maxStaff: planConfig.maxStaff,
        },
        currentTier: planConfig,
        razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
        isRazorpayLive: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        canSimulate: process.env.NODE_ENV !== 'production',
      };
    });
  }

  @Post('subscription/submit-proof')
  @Roles('owner')
  async submitOfflinePaymentProof(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(submitSubscriptionProofSchema)) body: SubmitSubscriptionProofInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cleanRef = body.referenceNumber.trim();
      const dupUtr = (
        await c.query(
          `SELECT invoice_number as "invoiceNumber"
           FROM platform_subscription_invoices
           WHERE lower(trim(reference_number)) = lower($1)
             AND status IN ('proof_submitted', 'paid')
             AND ($2::uuid IS NULL OR id != $2::uuid)
           LIMIT 1`,
          [cleanRef, body.invoiceId || null],
        )
      ).rows[0];
      if (dupUtr) {
        throw new BadRequestException(
          `UTR / Reference "${cleanRef}" has already been submitted or verified on invoice ${dupUtr.invoiceNumber}. Duplicate receipts cannot be reused.`,
        );
      }

      const cashHandoverStatus =
        body.paymentMethod === 'offline_cash' ? 'with_seller' : 'not_applicable';

      const tenant = (
        await c.query(
          `SELECT slug, name, onboarded_by_seller_id as "sellerId", onboarded_by_name as "sellerName"
           FROM tenants WHERE id = $1`,
          [user.tenantId],
        )
      ).rows[0];
      const slug = tenant?.slug || 'HOTEL';

      if (body.invoiceId) {
        const existingInv = (
          await c.query(
            `SELECT id, status, invoice_number as "invoiceNumber"
             FROM platform_subscription_invoices
             WHERE id = $1 AND tenant_id = $2`,
            [body.invoiceId, user.tenantId],
          )
        ).rows[0];

        if (!existingInv) {
          throw new BadRequestException('Assigned subscription invoice was not found.');
        }
        if (existingInv.status === 'paid') {
          throw new BadRequestException('This invoice is already verified & marked paid.');
        }

        await c.query(
          `UPDATE platform_subscription_invoices
           SET status = 'proof_submitted',
               payment_method = $2,
               amount = $3,
               reference_number = $4,
               payer_notes = $5,
               proof_image_data = coalesce($6, proof_image_data),
               submitted_by_user_id = $7,
               cash_handover_status = $8,
               rejection_reason = null
           WHERE id = $1`,
          [
            body.invoiceId,
            body.paymentMethod,
            body.amountPaid,
            cleanRef,
            body.payerNotes || null,
            body.proofImageData || null,
            user.id,
            cashHandoverStatus,
          ],
        );

        await this.audit.log(c, {
          tenantId: user.tenantId,
          userId: user.id,
          action: 'subscription.proof_submitted',
          entity: 'platform_subscription_invoice',
          entityId: body.invoiceId,
          meta: { invoiceNumber: existingInv.invoiceNumber, amount: body.amountPaid, reference: body.referenceNumber },
        });

        return {
          success: true,
          invoiceNumber: existingInv.invoiceNumber,
          message: `Payment proof submitted for ${existingInv.invoiceNumber} (Ref: ${body.referenceNumber}). Platform HQ will verify and activate your subscription shortly.`,
        };
      }

      const subRow = (
        await c.query(`SELECT plan_key FROM property_subscriptions WHERE tenant_id = $1 AND property_id = $2`, [
          user.tenantId,
          user.propertyId,
        ])
      ).rows[0];
      const planKey = body.planKey || subRow?.plan_key || 'growth';
      const now = new Date();
      const periodEnd = new Date(now);
      if (body.billingCycle === 'annual') {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else {
        periodEnd.setDate(periodEnd.getDate() + 30);
      }

      const invNum = `INV-${String(slug).toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;
      const ins = (
        await c.query(
          `INSERT INTO platform_subscription_invoices (
             tenant_id, invoice_number, plan_key, amount, currency, status,
             billing_period_start, billing_period_end, payment_method, reference_number,
             payer_notes, proof_image_data, sold_by_seller_id, sold_by_name, submitted_by_user_id,
             cash_handover_status, created_at
           )
           VALUES ($1, $2, $3, $4, 'INR', 'proof_submitted', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           RETURNING id`,
          [
            user.tenantId,
            invNum,
            planKey,
            body.amountPaid,
            now.toISOString().slice(0, 10),
            periodEnd.toISOString().slice(0, 10),
            body.paymentMethod,
            cleanRef,
            body.payerNotes || null,
            body.proofImageData || null,
            tenant?.sellerId || null,
            tenant?.sellerName || null,
            user.id,
            cashHandoverStatus,
            now.toISOString(),
          ],
        )
      ).rows[0];

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'subscription.proof_submitted',
        entity: 'platform_subscription_invoice',
        entityId: ins.id,
        meta: { invoiceNumber: invNum, amount: body.amountPaid, reference: body.referenceNumber },
      });

      return {
        success: true,
        invoiceNumber: invNum,
        message: `Payment proof submitted (${invNum} · ₹${body.amountPaid.toLocaleString('en-IN')}). Platform HQ will verify and mark Paid shortly.`,
      };
    });
  }

  @Post('subscription/checkout')
  @Roles('owner')
  async createSubscriptionCheckout(
    @CurrentUser() user: AuthUser,
    @Body() body: { planKey: string; billingCycle?: 'monthly' | 'annual' },
  ) {
    const plan = HOSPITALITY_PLAN_TIERS.find((t) => t.key === body.planKey);
    if (!plan) {
      throw new BadRequestException(`Invalid plan '${body.planKey}'`);
    }

    const billingCycle = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const baseFee =
      billingCycle === 'annual'
        ? Math.round(plan.monthlyPriceInr * 10) // 2 months free on annual
        : plan.monthlyPriceInr;

    const gstAmount = Math.round(baseFee * 0.18); // 18% IGST for SaaS software
    const totalAmount = baseFee + gstAmount;
    const amountInPaise = totalAmount * 100;

    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    const gatewayConfigured = Boolean(keyId && keySecret);

    let orderId = `order_offline_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    if (gatewayConfigured) {
      const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: 'INR',
          receipt: `sub_${user.tenantId.slice(0, 8)}_${Date.now()}`,
          notes: { tenantId: user.tenantId, propertyId: user.propertyId, planKey: plan.key, billingCycle },
        }),
      });
      const rzpData: any = await rzpRes.json().catch(() => null);
      if (!rzpRes.ok || !rzpData?.id) {
        throw new BadRequestException(rzpData?.error?.description || 'Failed to create Razorpay order.');
      }
      orderId = rzpData.id;
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const userRow = (
        await c.query(
          `SELECT email, full_name AS "fullName" FROM users WHERE id = $1`,
          [user.id],
        )
      ).rows[0];

      return {
        gatewayConfigured,
        orderId,
        planKey: plan.key,
        planName: plan.name,
        billingCycle,
        baseFee,
        gstRate: 18,
        gstAmount,
        totalAmount,
        currency: 'INR',
        amountInPaise,
        razorpayKeyId: keyId,
        customer: {
          email: userRow?.email || 'owner@hotel.com',
          name: userRow?.fullName || 'Hotel Owner',
        },
      };
    });
  }

  @Post('subscription/verify-payment')
  @Roles('owner')
  async verifyPayment(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      planKey: string;
      billingCycle?: 'monthly' | 'annual';
      razorpayPaymentId?: string;
      razorpayOrderId?: string;
      razorpaySignature?: string;
    },
  ) {
    const plan = HOSPITALITY_PLAN_TIERS.find((t) => t.key === body.planKey);
    if (!plan) throw new BadRequestException(`Invalid plan '${body.planKey}'`);

    const razorpaySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!razorpaySecret && process.env.ALLOW_TEST_SUBSCRIPTION_PAYMENTS !== 'true') {
      throw new BadRequestException(
        'Online Razorpay checkout is not configured on this server. Please submit your UPI/Bank payment proof instead.',
      );
    }
    if (razorpaySecret) {
      if (!body.razorpayPaymentId || !body.razorpayOrderId || !body.razorpaySignature) {
        throw new BadRequestException('Razorpay payment verification fields are required.');
      }
      const expectedSig = crypto
        .createHmac('sha256', razorpaySecret)
        .update(`${body.razorpayOrderId}|${body.razorpayPaymentId}`)
        .digest('hex');
      const sigBuf = Buffer.from(body.razorpaySignature, 'utf8');
      const expBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        throw new BadRequestException('Invalid Razorpay payment signature.');
      }
    }

    const billingCycle = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const baseFee =
      billingCycle === 'annual'
        ? Math.round(plan.monthlyPriceInr * 10)
        : plan.monthlyPriceInr;
    const totalAmount = Math.round(baseFee * 1.18);

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const now = new Date();
      const periodEnd = new Date(now);
      if (billingCycle === 'annual') {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else {
        periodEnd.setDate(periodEnd.getDate() + 30);
      }

      // Update property subscription
      await c.query(
        `UPDATE property_subscriptions
         SET plan_key = $3, status = 'active', current_period_end = $4
         WHERE tenant_id = $1 AND property_id = $2`,
        [user.tenantId, user.propertyId, body.planKey, periodEnd.toISOString()],
      );

      // Record SaaS invoice
      const tenantRes = await c.query(`SELECT slug FROM tenants WHERE id = $1`, [user.tenantId]);
      const slug = tenantRes.rows[0]?.slug || 'HOTEL';
      const invNum = `INV-${slug.toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;

      await c.query(
        `INSERT INTO platform_subscription_invoices (
           tenant_id, invoice_number, plan_key, amount, currency, status,
           billing_period_start, billing_period_end, paid_at, payment_method, created_at
         )
         VALUES ($1, $2, $3, $4, 'INR', 'paid', $5, $6, $7, $8, $7)`,
        [
          user.tenantId,
          invNum,
          body.planKey,
          totalAmount,
          now.toISOString().slice(0, 10),
          periodEnd.toISOString().slice(0, 10),
          now.toISOString(),
          body.razorpayPaymentId ? `razorpay_${body.razorpayPaymentId}` : 'razorpay_mandate',
        ],
      );

      this.entitlements.invalidate(user.propertyId);

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'subscription.payment_verified',
        entity: 'property_subscription',
        entityId: user.propertyId,
        meta: { plan: body.planKey, amount: totalAmount, invoiceNumber: invNum },
      });

      return {
        success: true,
        message: `Plan upgraded to ${plan.name} with auto-debit active! Period valid until ${periodEnd.toLocaleDateString('en-IN')}.`,
        invoiceNumber: invNum,
        periodEnd: periodEnd.toISOString(),
      };
    });
  }

  @Post('subscription/simulate')
  @Roles('owner')
  async simulateSubscriptionEvent(
    @CurrentUser() user: AuthUser,
    @Body() body: { action: 'charge_success' | 'payment_failed' | 'cancel' | 'reactivate' },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const tenantMeta = (
        await c.query(
          `select t.slug, u.email from tenants t join users u on u.tenant_id = t.id where t.id = $1 and u.id = $2`,
          [user.tenantId, user.id],
        )
      ).rows[0];
      const isPlatformHQ =
        tenantMeta?.slug === 'platform-hq' ||
        tenantMeta?.email === 'founder@antigravity-erp.com' ||
        tenantMeta?.email === 'ops@antigravity-erp.com';
      if (process.env.NODE_ENV === 'production' && !isPlatformHQ) {
        throw new ForbiddenException({
          code: 'SIMULATION_DISABLED',
          message: 'Billing simulation is disabled in production for client properties.',
        });
      }

      const current = (
        await c.query(
          `SELECT plan_key FROM property_subscriptions WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];
      const planKey = current?.plan_key || 'growth';

      const now = new Date();
      if (body.action === 'charge_success') {
        const periodEnd = new Date(now);
        periodEnd.setDate(periodEnd.getDate() + 30);
        await c.query(
          `UPDATE property_subscriptions
           SET status = 'active', current_period_end = $3
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId, periodEnd.toISOString()],
        );

        const feeMap: Record<string, number> = { starter: 2359, growth: 7079, enterprise: 23599 };
        const fee = feeMap[planKey] ?? 7079;
        const tenantRes = await c.query(`SELECT slug FROM tenants WHERE id = $1`, [user.tenantId]);
        const slug = tenantRes.rows[0]?.slug || 'HOTEL';
        const invNum = `INV-${slug.toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;

        await c.query(
          `INSERT INTO platform_subscription_invoices (
             tenant_id, invoice_number, plan_key, amount, currency, status,
             billing_period_start, billing_period_end, paid_at, payment_method, created_at
           )
           VALUES ($1, $2, $3, $4, 'INR', 'paid', $5, $6, $7, 'razorpay_mandate_auto_debit', $7)`,
          [user.tenantId, invNum, planKey, fee, now.toISOString().slice(0, 10), periodEnd.toISOString().slice(0, 10), now.toISOString()],
        );

        this.entitlements.invalidate(user.propertyId);
        return { success: true, message: `Simulated monthly auto-debit charge success. Invoice ${invNum} generated.` };
      } else if (body.action === 'payment_failed') {
        await c.query(
          `UPDATE property_subscriptions
           SET status = 'past_due'
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        );
        this.entitlements.invalidate(user.propertyId);
        return { success: true, message: 'Simulated payment mandate failure: status set to past_due (Grace Period Read-Only mode).' };
      } else if (body.action === 'cancel') {
        await c.query(
          `UPDATE property_subscriptions
           SET status = 'canceled'
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId],
        );
        this.entitlements.invalidate(user.propertyId);
        return { success: true, message: 'Simulated subscription cancellation.' };
      } else {
        const periodEnd = new Date(now);
        periodEnd.setDate(periodEnd.getDate() + 30);
        await c.query(
          `UPDATE property_subscriptions
           SET status = 'active', current_period_end = $3
           WHERE tenant_id = $1 AND property_id = $2`,
          [user.tenantId, user.propertyId, periodEnd.toISOString()],
        );
        this.entitlements.invalidate(user.propertyId);
        return { success: true, message: 'Subscription reactivated to Active.' };
      }
    });
  }

  @Post('subscription/webhook')
  @Public()
  async handleRazorpayWebhook(
    @Headers('x-razorpay-signature') signature: string,
    @Body() body: any,
  ) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      throw new BadRequestException('RAZORPAY_WEBHOOK_SECRET is not configured on this server.');
    }
    if (!signature) {
      throw new BadRequestException('Missing x-razorpay-signature header.');
    }
    const shasum = crypto.createHmac('sha256', webhookSecret);
    shasum.update(JSON.stringify(body));
    const digest = shasum.digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(digest, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new BadRequestException('Invalid webhook signature');
    }

    const event = String(body?.event || '');
    if (event === 'payment.captured' || event === 'payment_link.paid' || event === 'subscription.charged') {
      const entity =
        body?.payload?.payment?.entity ||
        body?.payload?.payment_link?.entity ||
        body?.payload?.subscription?.entity;
      const notes = entity?.notes || {};
      const tenantId = notes.tenantId || notes.tenant_id;
      const invoiceId = notes.invoiceId || notes.invoice_id;
      const amountInr = Number(entity?.amount || 0) / 100;
      const utr =
        entity?.acquirer_data?.rrn ||
        entity?.acquirer_data?.upi_transaction_id ||
        entity?.id ||
        `rzp_${Date.now()}`;

      if (tenantId) {
        await this.db.withTenant('', null, async (c) => {
          const now = new Date();
          const periodEnd = new Date(now);
          if (notes.billingCycle === 'annual') periodEnd.setFullYear(periodEnd.getFullYear() + 1);
          else periodEnd.setMonth(periodEnd.getMonth() + 1);

          let paidInvId: string | null = null;
          let sellerId: string | null = null;
          let isFirstSale = false;

          if (invoiceId) {
            const upd = await c.query(
              `UPDATE platform_subscription_invoices
               SET status = 'paid', paid_at = $2, payment_method = 'razorpay_webhook',
                   reference_number = coalesce(reference_number, $3),
                   verified_by_name = 'Razorpay Signed Webhook', verified_at = $2,
                   verification_source = 'razorpay_webhook', rejection_reason = null
               WHERE id = $1 AND tenant_id = $4 AND status != 'paid'
               RETURNING id, sold_by_seller_id as "soldBySellerId", is_first_sale as "isFirstSale"`,
              [invoiceId, now.toISOString(), String(utr), tenantId],
            );
            if (upd.rows[0]) {
              paidInvId = upd.rows[0].id;
              sellerId = upd.rows[0].soldBySellerId;
              isFirstSale = Boolean(upd.rows[0].isFirstSale);
            }
          }

          if (paidInvId || invoiceId === undefined) {
            const planKey = notes.planKey || 'growth';
            await c.query(`UPDATE tenants SET status = 'active', churned_at = null WHERE id = $1`, [tenantId]);
            await c.query(
              `UPDATE property_subscriptions SET plan_key = coalesce($2, plan_key), status = 'active', current_period_end = $3, trial_ends_at = null WHERE tenant_id = $1`,
              [tenantId, planKey, periodEnd.toISOString()],
            );

            if (!paidInvId && amountInr > 0) {
              const tMeta = (
                await c.query(`SELECT slug, onboarded_by_seller_id, onboarded_by_name FROM tenants WHERE id = $1`, [tenantId])
              ).rows[0];
              const invNum = `INV-${String(tMeta?.slug || 'HOTEL').toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;
              const ins = await c.query(
                `INSERT INTO platform_subscription_invoices (
                   tenant_id, invoice_number, plan_key, amount, currency, status,
                   billing_period_start, billing_period_end, paid_at, payment_method, reference_number,
                   sold_by_seller_id, sold_by_name, verified_by_name, verified_at, verification_source, created_at
                 )
                 VALUES ($1, $2, $3, $4, 'INR', 'paid', $5, $6, $7, 'razorpay_webhook', $8, $9, $10, 'Razorpay Signed Webhook', $7, 'razorpay_webhook', $7)
                 ON CONFLICT DO NOTHING
                 RETURNING id`,
                [
                  tenantId, invNum, planKey, amountInr,
                  now.toISOString().slice(0, 10), periodEnd.toISOString().slice(0, 10),
                  now.toISOString(), String(utr),
                  tMeta?.onboarded_by_seller_id || null, tMeta?.onboarded_by_name || null,
                ],
              );
              paidInvId = ins.rows[0]?.id || null;
              sellerId = tMeta?.onboarded_by_seller_id || null;
            }

            if (paidInvId && sellerId && amountInr > 0) {
              const seller = (await c.query(`SELECT commission_type, commission_value, renewal_commission_percent FROM platform_sellers WHERE id = $1`, [sellerId])).rows[0];
              if (seller) {
                const rate = isFirstSale ? Number(seller.commission_value || 0) : Number(seller.renewal_commission_percent || 0);
                const commAmt = seller.commission_type === 'flat' && isFirstSale ? rate : Math.round(((amountInr * rate) / 100) * 100) / 100;
                if (commAmt > 0) {
                  await c.query(
                    `INSERT INTO platform_commissions (seller_id, tenant_id, invoice_id, collected_amount, commission_type, commission_rate, commission_amount, status)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, 'earned') ON CONFLICT (invoice_id) DO NOTHING`,
                    [sellerId, tenantId, paidInvId, amountInr, seller.commission_type, rate, commAmt],
                  );
                }
              }
            }
          }
        });
      }
    }

    return { ok: true, event };
  }
}
