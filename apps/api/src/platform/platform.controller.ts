import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { randomBytes, randomInt } from 'node:crypto';
import { hash } from 'bcryptjs';
import { z } from 'zod';
import {
  HOSPITALITY_PLAN_TIERS,
  claimBankEntrySchema,
  createPlatformSellerSchema,
  importBankStatementSchema,
  markCommissionPaidSchema,
  rejectSubscriptionInvoiceSchema,
  updatePlatformSellerSchema,
  verifySubscriptionInvoiceSchema,
} from '@erp/shared';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { Roles } from '../common/roles';
import { Public } from '../auth/public';
import { createEmailChangeToken } from '../auth/email-verification';
import { buildActivationEmailHtml } from '../auth/auth.service';
import { accountActivationUrl, isEmailConfigured, sendTransactionalEmail } from '../auth/mailer';
import { env } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { parseBankStatementCredits } from './bank-reconcile';
import {
  hashOnboardOtp,
  signOnboardEmailVerificationToken,
  verifyOnboardEmailVerificationToken,
} from './onboard-otp';

const optionalSlugSchema = z
  .string()
  .trim()
  .max(40)
  .optional()
  .or(z.literal(''))
  .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : undefined))
  .refine(
    (v) => v === undefined || /^[a-z0-9][a-z0-9-]{1,39}$/.test(v),
    'Internal identifier must be lower-case alphanumeric with hyphens',
  );

const onboardHotelSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: optionalSlugSchema,
  contactEmail: z.string().trim().toLowerCase().email(),
  contactPhone: z.string().trim().min(5).max(30),
  planKey: z.enum(['starter', 'growth', 'enterprise']).default('growth'),
  ownerName: z.string().trim().min(2).max(120),
  ownerPassword: z
    .string()
    .max(100)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v && v.trim() ? v.trim() : undefined))
    .refine((v) => v === undefined || v.length >= 8, 'Password must be at least 8 characters if set'),
  billingStatus: z.enum(['paid', 'trialing', 'pending_payment']).default('paid'),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  trialDays: z.number().int().min(1).max(90).default(14),
  paymentMethod: z
    .enum(['offline_cash', 'offline_upi', 'offline_bank_transfer', 'offline_cheque', 'razorpay_mandate'])
    .default('offline_upi'),
  amountPaid: z.number().min(0).optional(),
  referenceNumber: z.string().trim().max(100).optional(),
  paymentNotes: z.string().trim().max(300).optional(),
  proofImageData: z
    .string()
    .max(2_800_000)
    .refine((v) => !v || v.startsWith('data:image/'), 'Proof must be a valid image')
    .optional(),
  sellerId: z.string().uuid().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  requestId: z.string().uuid().optional(),
  initialFloors: z.number().int().min(1).max(10).default(3),
  roomsPerFloor: z.number().int().min(1).max(20).default(4),
  seedInitialRooms: z.boolean().default(true),
});

const publicOnboardRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: optionalSlugSchema,
  contactEmail: z.string().trim().toLowerCase().email(),
  contactPhone: z.string().trim().min(5).max(30),
  city: z.string().trim().max(100).optional(),
  planKey: z.enum(['starter', 'growth', 'enterprise']).default('growth'),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  ownerName: z.string().trim().min(2).max(120),
  notes: z.string().trim().max(500).optional(),
  seedInitialRooms: z.boolean().default(false),
  initialFloors: z.number().int().min(1).max(6).default(3),
  roomsPerFloor: z.number().int().min(2).max(10).default(4),
  emailVerificationToken: z.string().trim().min(20, 'Please verify your email address with the 6-digit OTP first.'),
});

const sendOnboardEmailOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  hotelName: z.string().trim().max(120).optional(),
});

const verifyOnboardEmailOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

const recordOfflinePaymentSchema = z.object({
  planKey: z.enum(['starter', 'growth', 'enterprise']).optional(),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  months: z.number().int().min(1).max(24).optional(),
  amount: z.number().min(0).optional(),
  paymentMethod: z
    .enum(['offline_cash', 'offline_upi', 'offline_bank_transfer', 'offline_cheque', 'razorpay_mandate'])
    .default('offline_upi'),
  referenceNumber: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(300).optional(),
  proofImageData: z
    .string()
    .max(2_800_000)
    .refine((v) => !v || v.startsWith('data:image/'), 'Proof must be a valid image')
    .optional(),
  sellerId: z.string().uuid().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
});

const updateTenantStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  churnReason: z.string().optional(),
});

const updateTenantPlanSchema = z.object({
  planKey: z.enum(['starter', 'growth', 'enterprise']),
});

export interface PlatformTenantDto {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  contactEmail: string | null;
  contactPhone: string | null;
  churnReason: string | null;
  churnedAt: string | null;
  createdAt: string;
  planKey: string;
  monthlyFee: number;
  subStatus: 'active' | 'trialing' | 'past_due' | 'canceled';
  propertiesCount: number;
  totalRooms: number;
  totalStaff: number;
  lifetimeRevenue: number;
  ownerName?: string;
  ownerEmail?: string;
  onboardedBySellerId?: string | null;
  onboardedByName?: string | null;
}

export interface OnboardingRequestDto {
  id: string;
  hotelName: string;
  requestedSlug: string;
  ownerName: string;
  ownerEmail: string;
  contactPhone: string;
  city: string | null;
  planKey: string;
  billingCycle: string;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface PlatformSellerDto {
  id: string;
  userId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  accountMode: 'dedicated' | 'shared_roster' | 'shared_login';
  canAutoMarkPaid: boolean;
  commissionType: 'percent' | 'flat';
  commissionValue: number;
  renewalCommissionPercent: number;
  isActive: boolean;
  createdAt: string;
  hotelsCount: number;
  totalRevenueCollected: number;
  commissionEarned: number;
  commissionPaid: number;
}

export interface PlatformInvoiceQueueDto {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  invoiceNumber: string;
  planKey: string;
  amount: number;
  status: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  paidAt: string | null;
  paymentMethod: string | null;
  referenceNumber: string | null;
  notes: string | null;
  payerNotes: string | null;
  proofImageData: string | null;
  soldBySellerId: string | null;
  soldByName: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  verificationSource?: string | null;
  cashHandoverStatus?: string | null;
  bankMatchedEntryId?: string | null;
  createdAt: string;
}

export interface BankStatementEntryDto {
  id: string;
  txnDate: string | null;
  utrNumber: string;
  narration: string;
  creditAmount: number;
  matchedInvoiceId: string | null;
  matchedInvoiceNumber: string | null;
  claimedTenantId: string | null;
  claimedTenantName: string | null;
  batchLabel: string | null;
  createdAt: string;
}

export interface PlatformCommissionDto {
  id: string;
  sellerId: string;
  sellerName: string;
  tenantId: string;
  tenantName: string;
  invoiceId: string;
  invoiceNumber: string;
  collectedAmount: number;
  commissionType: 'percent' | 'flat';
  commissionRate: number;
  commissionAmount: number;
  status: 'earned' | 'paid' | 'void';
  payoutReference: string | null;
  payoutNotes: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PlatformActorContext {
  isMasterFounder: boolean;
  isSharedLogin: boolean;
  canAutoMarkPaid: boolean;
  sellerId: string | null;
  sellerName: string | null;
  userName: string;
  userEmail: string;
}

export interface PlatformOverviewDto {
  actor: PlatformActorContext;
  metrics: {
    mrr: number;
    arr: number;
    lifetimeRevenue: number;
    activeTenantsCount: number;
    activePropertiesCount: number;
    totalRoomsPowered: number;
    churnedCount: number;
    pastDueCount: number;
    churnRate: number;
    pendingRequestsCount?: number;
    pendingProofsCount?: number;
    commissionOwedTotal?: number;
  };
  tenants: PlatformTenantDto[];
  onboardingRequests: OnboardingRequestDto[];
  sellers: PlatformSellerDto[];
  pendingInvoices: PlatformInvoiceQueueDto[];
  recentPaidInvoices: PlatformInvoiceQueueDto[];
  commissions: PlatformCommissionDto[];
  bankEntries: BankStatementEntryDto[];
  pendingMigrations?: string[];
  timeline: {
    month: string;
    label: string;
    totalAmount: number;
    invoicesCount: number;
  }[];
  planTiers: typeof HOSPITALITY_PLAN_TIERS;
}

interface ResolvedPlatformActor extends PlatformActorContext {
  hqTenantId: string;
}

@Controller('platform')
export class PlatformController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  private async probePlatformSchema(c: any) {
    const row = (
      await c.query(
        `SELECT
           to_regclass('public.hotel_onboarding_requests') IS NOT NULL AS "hasOnboardingRequests",
           to_regclass('public.platform_sellers') IS NOT NULL AS "hasSellers",
           to_regclass('public.platform_commissions') IS NOT NULL AS "hasCommissions",
           to_regclass('public.platform_bank_statement_entries') IS NOT NULL AS "hasBankEntries",
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'tenants' AND column_name = 'onboarded_by_seller_id'
           ) AS "hasTenantSellerCols",
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'platform_subscription_invoices' AND column_name = 'reference_number'
           ) AS "hasInvoiceRefCols",
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'platform_subscription_invoices' AND column_name = 'sold_by_seller_id'
           ) AS "hasInvoiceSellerCols",
           EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'platform_subscription_invoices' AND column_name = 'verification_source'
           ) AS "hasInvoiceVerifyCols"`,
      )
    ).rows[0] || {};

    const pendingMigrations: string[] = [];
    if (!row.hasOnboardingRequests || !row.hasInvoiceRefCols) {
      pendingMigrations.push('068_onboarding_and_staff_requests.sql');
    }
    if (!row.hasSellers || !row.hasCommissions || !row.hasTenantSellerCols || !row.hasInvoiceSellerCols) {
      pendingMigrations.push('069_platform_sellers_proofs_commissions.sql');
    }
    if (!row.hasBankEntries || !row.hasInvoiceVerifyCols) {
      pendingMigrations.push('070_authentic_payment_verification.sql');
    }

    return {
      hasOnboardingRequests: Boolean(row.hasOnboardingRequests),
      hasSellers: Boolean(row.hasSellers),
      hasCommissions: Boolean(row.hasCommissions),
      hasBankEntries: Boolean(row.hasBankEntries),
      hasTenantSellerCols: Boolean(row.hasTenantSellerCols),
      hasInvoiceRefCols: Boolean(row.hasInvoiceRefCols),
      hasInvoiceSellerCols: Boolean(row.hasInvoiceSellerCols),
      hasInvoiceVerifyCols: Boolean(row.hasInvoiceVerifyCols),
      pendingMigrations,
    };
  }

  /** Resolves whether caller is Master HQ Founder (Saksham) or an active Platform Seller / Shared Sales Account */
  private async ensurePlatformAuthorized(c: any, user: AuthUser): Promise<ResolvedPlatformActor> {
    const tenantRes = await c.query('SELECT id, slug FROM tenants WHERE id = $1', [user.tenantId]);
    const userRes = await c.query('SELECT id, email, full_name FROM users WHERE id = $1', [user.id]);
    const slug = tenantRes.rows[0]?.slug;
    const email = String(userRes.rows[0]?.email || '').toLowerCase();
    const userName = String(userRes.rows[0]?.full_name || 'Platform Admin');

    const isPlatformHQ = slug === 'platform-hq';
    const isFounderEmail = email === 'founder@antigravity-erp.com' || email === 'ops@antigravity-erp.com';

    if (!isPlatformHQ && !isFounderEmail) {
      throw new ForbiddenException({
        code: 'PLATFORM_ACCESS_DENIED',
        message: 'This dashboard is confidential and restricted exclusively to SaaS Founder HQ and authorized sales reps.',
      });
    }

    const hasSellersTable = (
      await c.query(`SELECT to_regclass('public.platform_sellers') IS NOT NULL AS ok`)
    ).rows[0]?.ok;

    const sellerRow = hasSellersTable
      ? (
          await c.query(
            `SELECT id, full_name, account_mode, can_auto_mark_paid, is_active
             FROM platform_sellers
             WHERE user_id = $1 OR (email IS NOT NULL AND lower(email) = $2)
             ORDER BY created_at ASC LIMIT 1`,
            [user.id, email],
          )
        ).rows[0]
      : null;

    if (sellerRow && !sellerRow.is_active) {
      throw new ForbiddenException({
        code: 'SELLER_SUSPENDED',
        message: 'Your Platform Seller account has been suspended by HQ Founder.',
      });
    }

    const isMasterFounder = !sellerRow && user.role === 'owner';
    if (!isMasterFounder && !sellerRow) {
      throw new ForbiddenException({
        code: 'PLATFORM_ACCESS_DENIED',
        message: 'Ask the HQ Founder to register your email as an active Platform Seller first.',
      });
    }

    return {
      hqTenantId: tenantRes.rows[0]?.id || user.tenantId,
      isMasterFounder,
      isSharedLogin: sellerRow?.account_mode === 'shared_login',
      canAutoMarkPaid: Boolean(isMasterFounder || sellerRow?.can_auto_mark_paid),
      sellerId: sellerRow && sellerRow.account_mode === 'dedicated' ? sellerRow.id : null,
      sellerName: sellerRow && sellerRow.account_mode === 'dedicated' ? sellerRow.full_name : null,
      userName,
      userEmail: email,
    };
  }

  /** Resolves accountable seller based on caller role (Dedicated vs Shared Login vs Master HQ) */
  private async resolveAttributedSeller(
    c: any,
    actor: ResolvedPlatformActor,
    requestedSellerId?: string,
  ): Promise<{ sellerId: string | null; sellerName: string }> {
    // Dedicated rep is strictly locked to their own seller identity
    if (!actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId) {
      return { sellerId: actor.sellerId, sellerName: actor.sellerName || actor.userName };
    }

    if (requestedSellerId) {
      const sRow = (
        await c.query(
          `SELECT id, full_name, is_active FROM platform_sellers WHERE id = $1`,
          [requestedSellerId],
        )
      ).rows[0];
      if (!sRow || !sRow.is_active) {
        throw new BadRequestException('Selected seller was not found or is inactive.');
      }
      return { sellerId: sRow.id, sellerName: sRow.full_name };
    }

    if (actor.isSharedLogin) {
      throw new BadRequestException({
        code: 'SELLER_NAME_REQUIRED',
        message: 'This is a general shared seller login — please select your Seller Name before onboarding or recording payment.',
      });
    }

    // Master Founder direct onboarding without selecting an agent
    return { sellerId: null, sellerName: `${actor.userName} (HQ Direct)` };
  }

  /** Credits seller commission once an invoice reaches confirmed 'paid' status */
  private async awardCommissionForInvoice(
    c: any,
    invoice: { id: string; tenantId: string; amount: number; sellerId: string | null; isFirstSale: boolean },
  ) {
    if (!invoice.sellerId || invoice.amount <= 0) return;

    const seller = (
      await c.query(
        `SELECT id, commission_type, commission_value, renewal_commission_percent, is_active
         FROM platform_sellers WHERE id = $1`,
        [invoice.sellerId],
      )
    ).rows[0];
    if (!seller) return;

    // Check if tenant already had an earlier paid invoice
    const priorPaid = (
      await c.query(
        `SELECT count(*)::int as cnt FROM platform_subscription_invoices
         WHERE tenant_id = $1 AND status = 'paid' AND id != $2`,
        [invoice.tenantId, invoice.id],
      )
    ).rows[0]?.cnt ?? 0;

    const isInitial = invoice.isFirstSale || priorPaid === 0;
    let commissionAmount = 0;
    let commissionType: 'percent' | 'flat' = seller.commission_type;
    let commissionRate = Number(seller.commission_value || 0);

    if (isInitial) {
      if (commissionType === 'flat') {
        commissionAmount = Math.round(commissionRate * 100) / 100;
      } else {
        commissionAmount = Math.round(((invoice.amount * commissionRate) / 100) * 100) / 100;
      }
    } else {
      const renewalPct = Number(seller.renewal_commission_percent || 0);
      if (renewalPct <= 0) return;
      commissionType = 'percent';
      commissionRate = renewalPct;
      commissionAmount = Math.round(((invoice.amount * renewalPct) / 100) * 100) / 100;
    }

    if (commissionAmount <= 0) return;

    await c.query(
      `INSERT INTO platform_commissions (
         seller_id, tenant_id, invoice_id, collected_amount, commission_type, commission_rate, commission_amount, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'earned')
       ON CONFLICT (invoice_id) DO NOTHING`,
      [seller.id, invoice.tenantId, invoice.id, invoice.amount, commissionType, commissionRate, commissionAmount],
    );
  }

  /** Prevents reusing the same UTR / Reference number across invoices or hotels */
  private async assertUniqueUtr(c: any, referenceNumber?: string | null, excludeInvoiceId?: string) {
    const cleanRef = referenceNumber?.trim();
    if (!cleanRef || cleanRef.length < 4) return;
    const dup = (
      await c.query(
        `SELECT i.invoice_number as "invoiceNumber", t.name as "tenantName", i.status
         FROM platform_subscription_invoices i
         JOIN tenants t ON t.id = i.tenant_id
         WHERE lower(trim(i.reference_number)) = lower($1)
           AND i.status IN ('proof_submitted', 'paid')
           AND ($2::uuid IS NULL OR i.id != $2::uuid)
         LIMIT 1`,
        [cleanRef, excludeInvoiceId || null],
      )
    ).rows[0];
    if (dup) {
      throw new BadRequestException({
        code: 'DUPLICATE_UTR',
        message: `UTR / Reference "${cleanRef}" is already used on invoice ${dup.invoiceNumber} (${dup.tenantName}, ${dup.status}). Duplicate receipts cannot be reused.`,
      });
    }
  }

  @Roles('owner', 'manager')
  @Get('overview')
  async getOverview(@CurrentUser() user: AuthUser): Promise<PlatformOverviewDto> {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      const schema = await this.probePlatformSchema(c);

      // 1. Fetch all tenants (excluding platform-hq internal operations tenant from client metrics)
      const tenantsRes = await c.query(
        `SELECT t.id, t.slug, t.name, t.status, t.contact_email AS "contactEmail",
                t.contact_phone AS "contactPhone", t.churn_reason AS "churnReason",
                t.churned_at AS "churnedAt", t.created_at AS "createdAt"
                ${
                  schema.hasTenantSellerCols
                    ? `, t.onboarded_by_seller_id AS "onboardedBySellerId",
                         t.onboarded_by_name AS "onboardedByName",
                         t.contracted_monthly_fee::float8 AS "contractedMonthlyFee"`
                    : `, null::uuid AS "onboardedBySellerId",
                         null::text AS "onboardedByName",
                         null::float8 AS "contractedMonthlyFee"`
                }
         FROM tenants t
         WHERE t.slug != 'platform-hq'
         ORDER BY t.created_at DESC`,
      );

      // Plan fee lookup table (INR)
      const feeMap: Record<string, number> = {
        starter: 1999,
        growth: 5999,
        enterprise: 19999,
        basic: 1999,
        plus: 5999,
        premium: 19999,
      };

      // 2. Fetch Subscription Status & Latest SaaS Plan per tenant
      const subRes = await c.query(
        `SELECT DISTINCT ON (tenant_id) tenant_id, plan_key, status, trial_ends_at, current_period_end
         FROM property_subscriptions
         ORDER BY tenant_id, created_at ASC`,
      );
      const subMap = new Map<string, { planKey: string; status: string }>();
      for (const s of subRes.rows) {
        subMap.set(s.tenant_id, { planKey: s.plan_key, status: s.status });
      }

      const latestInvRes = await c.query(
        `SELECT DISTINCT ON (tenant_id) tenant_id, plan_key, amount, status
         FROM platform_subscription_invoices
         ORDER BY tenant_id, created_at DESC`,
      );
      const planMap = new Map<string, { planKey: string; amount: number; hasPending: boolean }>();
      for (const inv of latestInvRes.rows) {
        planMap.set(inv.tenant_id, {
          planKey: inv.plan_key,
          amount: Number(inv.amount),
          hasPending: inv.status === 'pending',
        });
      }

      // 3. Fetch properties count & accurate room counts per tenant across RLS scopes
      const roomCountsMap = new Map<string, number>();
      const propsCountMap = new Map<string, number>();

      for (const t of tenantsRes.rows) {
        await c.query("select set_config('app.tenant_id', $1, true)", [t.id]);
        const pRows = (await c.query('SELECT id FROM properties')).rows;
        propsCountMap.set(t.id, pRows.length);
        let tRooms = 0;
        for (const p of pRows) {
          await c.query("select set_config('app.property_id', $1, true)", [p.id]);
          const rCount = (await c.query('select count(*)::int as count from rooms')).rows[0]?.count ?? 0;
          tRooms += rCount;
        }
        roomCountsMap.set(t.id, tRooms);
      }
      // Reset session context
      await c.query("select set_config('app.tenant_id', $1, true)", [user.tenantId]);
      await c.query("select set_config('app.property_id', $1, true)", ['']);

      // 3. Fetch staff counts & owner emails per tenant
      const staffRes = await c.query(
        `SELECT u.tenant_id, count(u.id)::int AS total_staff,
                min(case when u.role = 'owner' then u.full_name end) as owner_name,
                min(case when u.role = 'owner' then u.email end) as owner_email
         FROM users u
         GROUP BY u.tenant_id`,
      );
      const staffMap = new Map<string, { totalStaff: number; ownerName?: string; ownerEmail?: string }>();
      for (const row of staffRes.rows) {
        staffMap.set(row.tenant_id, {
          totalStaff: row.total_staff,
          ownerName: row.owner_name,
          ownerEmail: row.owner_email,
        });
      }

      // 4. Fetch lifetime revenue paid per tenant
      const revRes = await c.query(
        `SELECT tenant_id, coalesce(sum(amount), 0)::float8 AS lifetime_rev
         FROM platform_subscription_invoices
         WHERE status = 'paid'
         GROUP BY tenant_id`,
      );
      const revMap = new Map<string, number>();
      for (const row of revRes.rows) {
        revMap.set(row.tenant_id, row.lifetime_rev);
      }

      // Format tenants (filtered to seller's own accounts if dedicated seller)
      const allTenants: PlatformTenantDto[] = tenantsRes.rows.map((t) => {
        const propsCount = propsCountMap.get(t.id) ?? 1;
        const totalRooms = roomCountsMap.get(t.id) ?? 0;
        const staffInfo = staffMap.get(t.id) || { totalStaff: 1 };
        const lifetimeRev = revMap.get(t.id) || 0;
        const subInfo = subMap.get(t.id);
        const planInfo = planMap.get(t.id);
        const planKey = subInfo?.planKey || planInfo?.planKey || 'growth';
        const monthlyFee = t.contractedMonthlyFee ?? feeMap[planKey] ?? planInfo?.amount ?? 5999;
        const subStatus: PlatformTenantDto['subStatus'] =
          t.status === 'suspended' || t.churnedAt || subInfo?.status === 'canceled'
            ? 'canceled'
            : subInfo?.status === 'past_due' || planInfo?.hasPending
            ? 'past_due'
            : subInfo?.status === 'trialing'
            ? 'trialing'
            : 'active';

        return {
          id: t.id,
          slug: t.slug,
          name: t.name,
          status: t.status,
          contactEmail: t.contactEmail,
          contactPhone: t.contactPhone,
          churnReason: t.churnReason,
          churnedAt: t.churnedAt,
          createdAt: t.createdAt,
          planKey,
          monthlyFee,
          subStatus,
          propertiesCount: propsCount,
          totalRooms,
          totalStaff: staffInfo.totalStaff,
          lifetimeRevenue: lifetimeRev,
          ownerName: staffInfo.ownerName,
          ownerEmail: staffInfo.ownerEmail,
          onboardedBySellerId: t.onboardedBySellerId ?? null,
          onboardedByName: t.onboardedByName ?? null,
        };
      });

      const tenants =
        !actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId
          ? allTenants.filter((t) => t.onboardedBySellerId === actor.sellerId)
          : allTenants;

      // Calculate SaaS KPIs
      const activeTenants = tenants.filter((t) => t.status === 'active' && t.subStatus !== 'canceled');
      const churnedTenants = tenants.filter((t) => t.status === 'suspended' || t.subStatus === 'canceled');
      const pastDueTenants = tenants.filter((t) => t.subStatus === 'past_due');

      const mrr = activeTenants.reduce((sum, t) => sum + (t.subStatus === 'active' ? t.monthlyFee : 0), 0);
      const arr = mrr * 12;
      const lifetimeRevenue = tenants.reduce((sum, t) => sum + t.lifetimeRevenue, 0);
      const activePropertiesCount = activeTenants.reduce((sum, t) => sum + t.propertiesCount, 0);
      const totalRoomsPowered = activeTenants.reduce((sum, t) => sum + t.totalRooms, 0);

      const totalEverOnboarded = tenants.length;
      const churnRate =
        totalEverOnboarded > 0
          ? Math.round((churnedTenants.length / totalEverOnboarded) * 1000) / 10
          : 0;

      // 5. Monthly Revenue Timeline (Past 12 months)
      const timelineRes = await c.query(
        `SELECT to_char(paid_at, 'YYYY-MM') AS "month",
                to_char(paid_at, 'Mon YYYY') AS "label",
                coalesce(sum(amount), 0)::float8 AS "totalAmount",
                count(*)::int AS "invoicesCount"
         FROM platform_subscription_invoices
         WHERE status = 'paid' AND paid_at IS NOT NULL
         GROUP BY 1, 2
         ORDER BY 1 ASC`,
      );

      const reqRes = { rows: [] as OnboardingRequestDto[] };

      // 6. Seller Directory & Aggregated Performance Metrics
      const sellersRes =
        schema.hasSellers && schema.hasCommissions && schema.hasTenantSellerCols && schema.hasInvoiceSellerCols
          ? await c.query(
              `SELECT s.id, s.user_id as "userId", s.full_name as "fullName", s.email, s.phone,
                      s.account_mode as "accountMode", s.can_auto_mark_paid as "canAutoMarkPaid",
                      s.commission_type as "commissionType", s.commission_value::float8 as "commissionValue",
                      s.renewal_commission_percent::float8 as "renewalCommissionPercent",
                      s.is_active as "isActive", s.created_at as "createdAt",
                      coalesce((SELECT count(*)::int FROM tenants t WHERE t.onboarded_by_seller_id = s.id), 0) as "hotelsCount",
                      coalesce((SELECT sum(i.amount)::float8 FROM platform_subscription_invoices i WHERE i.sold_by_seller_id = s.id AND i.status = 'paid'), 0) as "totalRevenueCollected",
                      coalesce((SELECT sum(c2.commission_amount)::float8 FROM platform_commissions c2 WHERE c2.seller_id = s.id AND c2.status != 'void'), 0) as "commissionEarned",
                      coalesce((SELECT sum(c3.commission_amount)::float8 FROM platform_commissions c3 WHERE c3.seller_id = s.id AND c3.status = 'paid'), 0) as "commissionPaid"
               FROM platform_sellers s
               ORDER BY s.is_active DESC, s.full_name ASC`,
            )
          : { rows: [] };

      const invExtraCols = `
        ${schema.hasInvoiceRefCols ? 'i.reference_number as "referenceNumber", i.notes,' : 'null::text as "referenceNumber", null::text as notes,'}
        ${schema.hasInvoiceSellerCols ? 'i.payer_notes as "payerNotes", i.proof_image_data as "proofImageData", i.sold_by_seller_id as "soldBySellerId", i.sold_by_name as "soldByName", i.verified_by_name as "verifiedByName", i.verified_at as "verifiedAt", i.rejection_reason as "rejectionReason",' : 'null::text as "payerNotes", null::text as "proofImageData", null::uuid as "soldBySellerId", null::text as "soldByName", null::text as "verifiedByName", null::timestamptz as "verifiedAt", null::text as "rejectionReason",'}
        ${schema.hasInvoiceVerifyCols ? 'i.verification_source as "verificationSource", i.cash_handover_status as "cashHandoverStatus", i.bank_matched_entry_id as "bankMatchedEntryId",' : 'null::text as "verificationSource", null::text as "cashHandoverStatus", null::uuid as "bankMatchedEntryId",'}
      `;

      // 7. Payment Proofs & Pending Verification Invoices
      const pendingInvRes = await c.query(
        `SELECT i.id, i.tenant_id as "tenantId", t.name as "tenantName", t.slug as "tenantSlug",
                i.invoice_number as "invoiceNumber", i.plan_key as "planKey", i.amount::float8 as amount,
                i.status, i.billing_period_start as "billingPeriodStart", i.billing_period_end as "billingPeriodEnd",
                i.paid_at as "paidAt", i.payment_method as "paymentMethod",
                ${invExtraCols}
                i.created_at as "createdAt"
         FROM platform_subscription_invoices i
         JOIN tenants t ON t.id = i.tenant_id
         WHERE i.status IN ('pending', 'proof_submitted', 'rejected')
         ORDER BY case when i.status = 'proof_submitted' then 1 when i.status = 'pending' then 2 else 3 end, i.created_at DESC
         LIMIT 50`,
      );

      const sellerFilterSql =
        schema.hasInvoiceSellerCols && !actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId
          ? 'AND i.sold_by_seller_id = $1'
          : '';
      const sellerFilterParams =
        schema.hasInvoiceSellerCols && !actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId
          ? [actor.sellerId]
          : [];

      const paidInvRes = await c.query(
        `SELECT i.id, i.tenant_id as "tenantId", t.name as "tenantName", t.slug as "tenantSlug",
                i.invoice_number as "invoiceNumber", i.plan_key as "planKey", i.amount::float8 as amount,
                i.status, i.billing_period_start as "billingPeriodStart", i.billing_period_end as "billingPeriodEnd",
                i.paid_at as "paidAt", i.payment_method as "paymentMethod",
                ${invExtraCols}
                i.created_at as "createdAt"
         FROM platform_subscription_invoices i
         JOIN tenants t ON t.id = i.tenant_id
         WHERE i.status = 'paid'
         ${sellerFilterSql}
         ORDER BY coalesce(i.paid_at, i.created_at) DESC
         LIMIT 30`,
        sellerFilterParams,
      );

      const bankEntriesRes =
        actor.isMasterFounder && schema.hasBankEntries
          ? await c.query(
              `SELECT b.id, b.txn_date::text as "txnDate", b.utr_number as "utrNumber", b.narration,
                      b.credit_amount::float8 as "creditAmount", b.matched_invoice_id as "matchedInvoiceId",
                      inv.invoice_number as "matchedInvoiceNumber",
                      b.claimed_tenant_id as "claimedTenantId", t.name as "claimedTenantName",
                      b.batch_label as "batchLabel", b.created_at as "createdAt"
               FROM platform_bank_statement_entries b
               LEFT JOIN platform_subscription_invoices inv ON inv.id = b.matched_invoice_id
               LEFT JOIN tenants t ON t.id = b.claimed_tenant_id
               ORDER BY (b.matched_invoice_id IS NULL AND b.claimed_tenant_id IS NULL) DESC, b.created_at DESC
               LIMIT 60`,
            )
          : { rows: [] };

      const commRes =
        schema.hasCommissions && schema.hasSellers
          ? await c.query(
              `SELECT pc.id, pc.seller_id as "sellerId", s.full_name as "sellerName",
                      pc.tenant_id as "tenantId", t.name as "tenantName",
                      pc.invoice_id as "invoiceId", i.invoice_number as "invoiceNumber",
                      pc.collected_amount::float8 as "collectedAmount", pc.commission_type as "commissionType",
                      pc.commission_rate::float8 as "commissionRate", pc.commission_amount::float8 as "commissionAmount",
                      pc.status, pc.payout_reference as "payoutReference", pc.payout_notes as "payoutNotes",
                      pc.paid_at as "paidAt", pc.created_at as "createdAt"
               FROM platform_commissions pc
               JOIN platform_sellers s ON s.id = pc.seller_id
               JOIN tenants t ON t.id = pc.tenant_id
               JOIN platform_subscription_invoices i ON i.id = pc.invoice_id
               ${!actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId ? 'WHERE pc.seller_id = $1' : ''}
               ORDER BY case when pc.status = 'earned' then 1 else 2 end, pc.created_at DESC
               LIMIT 100`,
              !actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId ? [actor.sellerId] : [],
            )
          : { rows: [] };

      const pendingProofsCount = pendingInvRes.rows.filter((inv) => inv.status === 'proof_submitted').length;
      const commissionOwedTotal = commRes.rows
        .filter((r) => r.status === 'earned')
        .reduce((s, r) => s + Number(r.commissionAmount || 0), 0);

      return {
        actor: {
          isMasterFounder: actor.isMasterFounder,
          isSharedLogin: actor.isSharedLogin,
          canAutoMarkPaid: actor.canAutoMarkPaid,
          sellerId: actor.sellerId,
          sellerName: actor.sellerName,
          userName: actor.userName,
          userEmail: actor.userEmail,
        },
        metrics: {
          mrr,
          arr,
          lifetimeRevenue,
          activeTenantsCount: activeTenants.length,
          activePropertiesCount,
          totalRoomsPowered,
          churnedCount: churnedTenants.length,
          pastDueCount: pastDueTenants.length,
          churnRate,
          pendingRequestsCount: reqRes.rows.length,
          pendingProofsCount,
          commissionOwedTotal,
        },
        tenants,
        onboardingRequests: actor.isMasterFounder ? reqRes.rows : [],
        sellers: sellersRes.rows,
        pendingInvoices:
          !actor.isMasterFounder && !actor.isSharedLogin && actor.sellerId
            ? pendingInvRes.rows.filter((r) => r.soldBySellerId === actor.sellerId)
            : pendingInvRes.rows,
        recentPaidInvoices: paidInvRes.rows,
        commissions: commRes.rows,
        bankEntries: bankEntriesRes.rows,
        pendingMigrations: schema.pendingMigrations,
        timeline: timelineRes.rows,
        planTiers: HOSPITALITY_PLAN_TIERS,
      };
    });
  }

  /** Generates a clean unique internal slug from a hotel name (hidden from end users) */
  private async resolveUniqueInternalSlug(c: any, name: string, explicitSlug?: string): Promise<string> {
    if (explicitSlug) {
      const taken = (await c.query('SELECT id FROM tenants WHERE slug = $1', [explicitSlug])).rows[0];
      if (!taken) return explicitSlug;
    }

    const base =
      (explicitSlug || name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'hotel';
    const normalizedBase = base.length >= 2 ? base : `${base}01`;

    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate =
        attempt === 0
          ? normalizedBase
          : `${normalizedBase.slice(0, 30)}-${attempt + 1}`;
      const conflict = (
        await c.query('SELECT id FROM tenants WHERE slug = $1', [candidate])
      ).rows[0];
      if (!conflict) return candidate;
    }
    return `${normalizedBase.slice(0, 26)}-${randomBytes(3).toString('hex')}`;
  }

  /**
   * Step 3 pre-registration email OTP verification:
   * Sends a 6-digit code to verify ownership BEFORE advancing to Step 4 / payment / workspace creation.
   */
  @Public()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('onboard-email/send-otp')
  async sendOnboardEmailOtp(
    @Body(new ZodPipe(sendOnboardEmailOtpSchema)) body: z.infer<typeof sendOnboardEmailOtpSchema>,
  ) {
    if (!isEmailConfigured()) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_NOT_CONFIGURED',
        message: 'Email verification service is not configured right now. Please try again later.',
      });
    }

    const email = body.email.toLowerCase().trim();
    const recentCount =
      (
        await this.db.query(
          `SELECT count(*)::int AS count FROM onboard_email_otps
           WHERE lower(trim(email)) = $1 AND created_at > now() - interval '10 minutes'`,
          [email],
        )
      ).rows[0]?.count ?? 0;

    if (recentCount >= 3) {
      throw new BadRequestException({
        code: 'TOO_MANY_OTP_REQUESTS',
        message: 'Too many verification codes requested. Please wait a few minutes before trying again.',
      });
    }

    await this.db.query(
      `UPDATE onboard_email_otps SET consumed_at = now()
       WHERE lower(trim(email)) = $1 AND consumed_at IS NULL`,
      [email],
    );

    const otp = randomInt(100000, 999999).toString();
    const otpHash = hashOnboardOtp(email, otp);

    const ins = await this.db.query(
      `INSERT INTO onboard_email_otps (email, otp_hash, expires_at)
       VALUES ($1, $2, now() + interval '10 minutes')
       RETURNING id`,
      [email, otpHash],
    );

    const safeHotel = (body.hotelName || 'your hotel')
      .replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

    try {
      await sendTransactionalEmail({
        to: email,
        subject: `Verify your email for Aura PMS: ${otp}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
            <h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Verify Your Email Address</h2>
            <p style="color: #475569; font-size: 14px; line-height: 1.5;">Use the 6-digit verification code below to confirm your email and continue registering <strong>${safeHotel}</strong> on Aura PMS:</p>
            <div style="margin: 24px 0; text-align: center; padding: 18px; background: #f8fafc; border-radius: 12px; border: 1px dashed #cbd5e1;">
              <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0f172a;">${otp}</span>
            </div>
            <p style="color: #64748b; font-size: 12px; line-height: 1.4;">This code expires in 10 minutes. If you did not start a registration, you can safely ignore this email.</p>
          </div>
        `,
      });
    } catch (err) {
      console.error('[PlatformController] Failed to dispatch onboard email OTP:', err);
      await this.db.query(`DELETE FROM onboard_email_otps WHERE id = $1`, [ins.rows[0].id]).catch(() => undefined);
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_FAILED',
        message: 'Could not send verification email right now. Please check the email address and try again.',
      });
    }

    return {
      ok: true,
      message: `A 6-digit verification code has been sent to ${email}. Check Inbox and Spam/Junk.`,
    };
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('onboard-email/verify-otp')
  async verifyOnboardEmailOtp(
    @Body(new ZodPipe(verifyOnboardEmailOtpSchema)) body: z.infer<typeof verifyOnboardEmailOtpSchema>,
  ) {
    const email = body.email.toLowerCase().trim();
    const activeOtp = (
      await this.db.query(
        `SELECT id, otp_hash, attempts, expires_at
         FROM onboard_email_otps
         WHERE lower(trim(email)) = $1 AND consumed_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [email],
      )
    ).rows[0];

    if (!activeOtp || new Date(activeOtp.expires_at).getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: 'The verification code has expired or is invalid. Please request a new code.',
      });
    }

    if (activeOtp.attempts >= 5) {
      await this.db.query(`UPDATE onboard_email_otps SET consumed_at = now() WHERE id = $1`, [activeOtp.id]);
      throw new BadRequestException({
        code: 'TOO_MANY_FAILED_ATTEMPTS',
        message: 'Too many incorrect attempts. Please request a new verification code.',
      });
    }

    if (hashOnboardOtp(email, body.otp) !== activeOtp.otp_hash) {
      await this.db.query(`UPDATE onboard_email_otps SET attempts = attempts + 1 WHERE id = $1`, [activeOtp.id]);
      const remaining = 4 - activeOtp.attempts;
      throw new BadRequestException({
        code: 'INVALID_OTP',
        message: `Incorrect verification code. ${remaining > 0 ? `${remaining} attempt(s) remaining.` : 'Please request a new code.'}`,
      });
    }

    await this.db.query(`UPDATE onboard_email_otps SET consumed_at = now() WHERE id = $1`, [activeOtp.id]);

    return {
      ok: true,
      verified: true,
      email,
      verificationToken: signOnboardEmailVerificationToken(email, env.jwtSecret),
    };
  }

  /**
   * Public self-serve onboarding automatically provisions the workspace with no manual HQ approval.
   * (Future hook: payment checkout/webhook verification will sit right before calling this helper.)
   * Requires a valid emailVerificationToken proving Step 3 OTP verification for contactEmail.
   */
  @Public()
  @Post('onboard-request')
  async submitOnboardRequest(
    @Body(new ZodPipe(publicOnboardRequestSchema)) body: z.infer<typeof publicOnboardRequestSchema>,
  ) {
    if (!verifyOnboardEmailVerificationToken(body.emailVerificationToken, body.contactEmail, env.jwtSecret)) {
      throw new BadRequestException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email address with the 6-digit OTP code on Step 3 before completing registration.',
      });
    }

    const feeMap: Record<string, number> = { starter: 1999, growth: 5999, enterprise: 19999 };
    const baseMonthly = feeMap[body.planKey] ?? 5999;
    const totalFee = body.billingCycle === 'annual' ? baseMonthly * 10 : baseMonthly;
    const contractedMonthlyFee =
      body.billingCycle === 'annual' ? Math.round((totalFee / 12) * 100) / 100 : totalFee;

    // Pre-generate password hash and activation token outside the DB transaction.
    const randomPwHash = await hash(randomBytes(24).toString('hex'), 10);
    const { token: activationToken, tokenHash: activationTokenHash } = createEmailChangeToken();
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + 14);

    const provisioned = await this.db.withTenant('', null, async (c) => {
      const resolvedSlug = await this.resolveUniqueInternalSlug(c, body.name, body.slug);

      // 1. Create active tenant
      const tRes = await c.query(
        `INSERT INTO tenants (
           slug, name, vertical, status, contact_email, contact_phone, billing_cycle,
           onboarded_by_name, contracted_monthly_fee
         )
         VALUES ($1, $2, 'hotel', 'active', $3, $4, $5, 'Self-Serve', $6)
         RETURNING id`,
        [
          resolvedSlug,
          body.name,
          body.contactEmail,
          body.contactPhone,
          body.billingCycle,
          contractedMonthlyFee,
        ],
      );
      const newTenantId = tRes.rows[0].id as string;

      await c.query("SELECT set_config('app.tenant_id', $1, true)", [newTenantId]);

      // 2. Create default active property
      const pRes = await c.query(
        `INSERT INTO properties (tenant_id, name, timezone, currency, is_default, status)
         VALUES ($1, $2, 'Asia/Kolkata', 'INR', true, 'active')
         RETURNING id`,
        [newTenantId, body.name],
      );
      const newPropertyId = pRes.rows[0].id as string;

      await c.query("SELECT set_config('app.property_id', $1, true)", [newPropertyId]);

      // 3. Create 14-day free trial subscription (switches to 'active' once payment step is added)
      await c.query(
        `INSERT INTO property_subscriptions (tenant_id, property_id, plan_key, status, trial_ends_at, current_period_end)
         VALUES ($1, $2, $3, 'trialing', $4, NULL)`,
        [newTenantId, newPropertyId, body.planKey, trialEnd.toISOString()],
      );

      // 4. Create owner user (is_active = false until activated via email link or verified Google Sign-In)
      const uRes = await c.query(
        `INSERT INTO users (tenant_id, email, password_hash, full_name, role, is_active)
         VALUES ($1, $2, $3, $4, 'owner', false)
         RETURNING id`,
        [newTenantId, body.contactEmail, randomPwHash, body.ownerName],
      );
      const newUserId = uRes.rows[0].id as string;

      await c.query(
        `INSERT INTO property_users (tenant_id, property_id, user_id, role)
         VALUES ($1, $2, $3, 'owner')`,
        [newTenantId, newPropertyId, newUserId],
      );

      // 5. Optional starter room inventory from Step 4
      const roomsCreated = body.seedInitialRooms
        ? await this.seedStarterRooms(c, newTenantId, newPropertyId, body.initialFloors, body.roomsPerFloor)
        : 0;

      // 6. Persist 24-hour one-time activation & password creation token
      await c.query(
        `INSERT INTO user_password_reset_tokens (token_hash, tenant_id, user_id, expires_at)
         VALUES ($1, $2, $3, now() + interval '24 hours')`,
        [activationTokenHash, newTenantId, newUserId],
      );

      await this.audit.log(c, {
        tenantId: newTenantId,
        userId: newUserId,
        action: 'platform.tenant_self_onboard',
        entity: 'tenant',
        entityId: newTenantId,
        meta: {
          name: body.name,
          slug: resolvedSlug,
          plan: body.planKey,
          billingCycle: body.billingCycle,
          rooms: roomsCreated,
          city: body.city || null,
        },
      });

      return { newTenantId, newPropertyId, newUserId, roomsCreated, resolvedSlug };
    });

    // 7. Dispatch activation & password creation email (Brevo or Resend over HTTPS)
    let emailSent = false;
    if (isEmailConfigured()) {
      try {
        const activateLink = accountActivationUrl(env.appBaseUrl, activationToken);
        await sendTransactionalEmail({
          to: body.contactEmail,
          toName: body.ownerName,
          subject: `Activate your ${body.name} account & create your password`,
          html: buildActivationEmailHtml({
            fullName: body.ownerName,
            hotelName: body.name,
            tenantSlug: provisioned.resolvedSlug,
            activateLink,
          }),
        });
        emailSent = true;
      } catch (err) {
        console.error('[PlatformController] Failed to send activation email after self-onboard:', err);
      }
    } else {
      console.warn(
        `[PlatformController] Email not configured; skipped sending activation email for ${body.contactEmail} (${provisioned.resolvedSlug}).`,
      );
    }

    const message = emailSent
      ? `Hotel '${body.name}' created! Check ${body.contactEmail} for your activation & password setup link, or sign in with Google 1-Click.`
      : `Hotel '${body.name}' created! Email delivery is not configured yet — click "Continue with Google" using ${body.contactEmail} to activate and create your password right away.`;

    return {
      success: true,
      emailSent,
      email: body.contactEmail,
      tenantSlug: provisioned.resolvedSlug,
      tenantName: body.name,
      roomsCreated: provisioned.roomsCreated,
      message,
    };
  }

  private async seedStarterRooms(
    c: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> },
    tenantId: string,
    propertyId: string,
    initialFloors: number,
    roomsPerFloor: number,
  ): Promise<number> {
    const type1 = (
      await c.query(
        `INSERT INTO room_types (tenant_id, property_id, name, base_rate, capacity, description)
         VALUES ($1, $2, 'Standard Deluxe Room', 4500, 2, 'Spacious AC room with king bed & private bath')
         RETURNING id`,
        [tenantId, propertyId],
      )
    ).rows[0].id;

    const type2 = (
      await c.query(
        `INSERT INTO room_types (tenant_id, property_id, name, base_rate, capacity, description)
         VALUES ($1, $2, 'Executive Suite', 7500, 3, 'Living area, king bed and luxury amenities')
         RETURNING id`,
        [tenantId, propertyId],
      )
    ).rows[0].id;

    const types = [type1, type2];
    let roomsCreated = 0;
    for (let f = 1; f <= initialFloors; f++) {
      for (let r = 1; r <= roomsPerFloor; r++) {
        const roomNum = `${f}${r.toString().padStart(2, '0')}`;
        const tId = types[(f + r) % types.length];
        await c.query(
          `INSERT INTO rooms (tenant_id, property_id, room_type_id, number, floor, status)
           VALUES ($1, $2, $3, $4, $5, 'available')`,
          [tenantId, propertyId, tId, roomNum, f],
        );
        roomsCreated++;
      }
    }
    return roomsCreated;
  }

  @Roles('owner', 'manager')
  @Post('onboard-hotel')
  async onboardHotel(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(onboardHotelSchema)) body: z.infer<typeof onboardHotelSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      const attributed = await this.resolveAttributedSeller(c, actor, body.sellerId);
      const resolvedSlug = await this.resolveUniqueInternalSlug(c, body.name, body.slug);

      const feeMap: Record<string, number> = { starter: 1999, growth: 5999, enterprise: 19999 };
      const baseMonthly = feeMap[body.planKey] ?? 5999;
      const calculatedFee = body.billingCycle === 'annual' ? baseMonthly * 10 : baseMonthly;
      const finalFee = body.amountPaid !== undefined ? body.amountPaid : calculatedFee;
      const contractedMonthlyFee =
        body.billingCycle === 'annual' ? Math.round((finalFee / 12) * 100) / 100 : finalFee;

      // 1. Create Tenant with Seller Attribution
      const tRes = await c.query(
        `INSERT INTO tenants (
           slug, name, vertical, status, contact_email, contact_phone, billing_cycle,
           onboarded_by_seller_id, onboarded_by_name, onboarded_by_user_id, contracted_monthly_fee
         )
         VALUES ($1, $2, 'hotel', 'active', $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          resolvedSlug,
          body.name,
          body.contactEmail,
          body.contactPhone,
          body.billingCycle,
          attributed.sellerId,
          attributed.sellerName,
          user.id,
          contractedMonthlyFee,
        ],
      );
      const newTenantId = tRes.rows[0].id;

      // Set tenant context for RLS
      await c.query("SELECT set_config('app.tenant_id', $1, true)", [newTenantId]);

      // 2. Create Default Property
      const pRes = await c.query(
        `INSERT INTO properties (tenant_id, name, timezone, currency, is_default, status)
         VALUES ($1, $2, 'Asia/Kolkata', 'INR', true, 'active')
         RETURNING id`,
        [newTenantId, body.name],
      );
      const newPropertyId = pRes.rows[0].id;

      // Set property context
      await c.query("SELECT set_config('app.property_id', $1, true)", [newPropertyId]);

      // 3. Determine instant paid vs HQ verification required (for unprivileged field sellers)
      const now = new Date();
      const periodEnd = new Date(now);
      if (body.billingCycle === 'annual') {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else {
        periodEnd.setDate(periodEnd.getDate() + 30);
      }
      const trialEnd = new Date(now);
      trialEnd.setDate(trialEnd.getDate() + (body.trialDays || 14));

      const isConfirmedPaid = body.billingStatus === 'paid' && actor.canAutoMarkPaid;
      const awaitingHqVerify = body.billingStatus === 'paid' && !actor.canAutoMarkPaid;

      const subStatus = isConfirmedPaid
        ? 'active'
        : body.billingStatus === 'trialing'
        ? 'trialing'
        : 'past_due';

      await c.query(
        `INSERT INTO property_subscriptions (tenant_id, property_id, plan_key, status, trial_ends_at, current_period_end)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          newTenantId,
          newPropertyId,
          body.planKey,
          subStatus,
          body.billingStatus === 'trialing' ? trialEnd.toISOString() : null,
          isConfirmedPaid ? periodEnd.toISOString() : null,
        ],
      );

      // 4. Create Owner Account (supports passwordless Google 1-Click & Email OTP if no manual password given)
      const rawPassword = body.ownerPassword || randomBytes(24).toString('hex');
      const pwHash = await hash(rawPassword, 10);
      const uRes = await c.query(
        `INSERT INTO users (tenant_id, email, password_hash, full_name, role)
         VALUES ($1, $2, $3, $4, 'owner')
         RETURNING id`,
        [newTenantId, body.contactEmail.toLowerCase().trim(), pwHash, body.ownerName.trim()],
      );
      const newUserId = uRes.rows[0].id;

      await c.query(
        `INSERT INTO property_users (tenant_id, property_id, user_id, role)
         VALUES ($1, $2, $3, 'owner')`,
        [newTenantId, newPropertyId, newUserId],
      );

      // 5. Seed Clean Starter Inventory if requested
      const roomsCreated = body.seedInitialRooms
        ? await this.seedStarterRooms(c, newTenantId, newPropertyId, body.initialFloors, body.roomsPerFloor)
        : 0;

      // 6. Record SaaS Invoice + Proof + Commission (if Confirmed Paid)
      const invNum = `INV-${resolvedSlug.toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;

      if (body.billingStatus === 'paid' || body.billingStatus === 'pending_payment') {
        if (body.billingStatus === 'paid') {
          await this.assertUniqueUtr(c, body.referenceNumber);
        }
        const invStatus = isConfirmedPaid
          ? 'paid'
          : awaitingHqVerify
          ? 'proof_submitted'
          : 'pending';

        const verificationSource = isConfirmedPaid
          ? body.paymentMethod === 'offline_cash'
            ? 'cash_handover'
            : 'manual_hq_bank_app'
          : null;
        const cashHandoverStatus =
          body.paymentMethod === 'offline_cash'
            ? isConfirmedPaid
              ? 'deposited_to_hq'
              : 'with_seller'
            : 'not_applicable';

        const invRes = await c.query(
          `INSERT INTO platform_subscription_invoices (
             tenant_id, invoice_number, plan_key, amount, currency, status,
             billing_period_start, billing_period_end, paid_at, payment_method,
             reference_number, notes, proof_image_data, sold_by_seller_id, sold_by_name,
             submitted_by_user_id, verified_by_user_id, verified_by_name, verified_at,
             verification_source, cash_handover_status, is_first_sale, created_at
           )
           VALUES ($1, $2, $3, $4, 'INR', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, true, $21)
           RETURNING id`,
          [
            newTenantId,
            invNum,
            body.planKey,
            finalFee,
            invStatus,
            now.toISOString().slice(0, 10),
            periodEnd.toISOString().slice(0, 10),
            isConfirmedPaid ? now.toISOString() : null,
            body.paymentMethod,
            body.referenceNumber || null,
            body.paymentNotes || null,
            body.proofImageData || null,
            attributed.sellerId,
            attributed.sellerName,
            user.id,
            isConfirmedPaid ? user.id : null,
            isConfirmedPaid ? actor.userName : null,
            isConfirmedPaid ? now.toISOString() : null,
            verificationSource,
            cashHandoverStatus,
            now.toISOString(),
          ],
        );

        if (isConfirmedPaid && invRes.rows[0]?.id) {
          await this.awardCommissionForInvoice(c, {
            id: invRes.rows[0].id,
            tenantId: newTenantId,
            amount: finalFee,
            sellerId: attributed.sellerId,
            isFirstSale: true,
          });
        }
      }

      // 7. If provisioned from an onboarding request, mark it approved
      if (body.requestId) {
        await c.query(
          `UPDATE hotel_onboarding_requests
           SET status = 'approved', provisioned_tenant_id = $2, reviewed_by = $3, reviewed_at = $4
           WHERE id = $1`,
          [body.requestId, newTenantId, user.id, now.toISOString()],
        );
      }

      await this.audit.log(c, {
        tenantId: newTenantId,
        userId: user.id,
        action: 'platform.tenant_onboard',
        entity: 'tenant',
        entityId: newTenantId,
        meta: {
          name: body.name,
          slug: resolvedSlug,
          plan: body.planKey,
          billingStatus: body.billingStatus,
          awaitingHqVerify,
          soldBy: attributed.sellerName,
          paymentMethod: body.paymentMethod,
          rooms: roomsCreated,
        },
      });

      const statusMsg = isConfirmedPaid
        ? 'Paid & Active (Commission credited)'
        : awaitingHqVerify
        ? 'Created — Payment Proof submitted to HQ Founder for verification'
        : body.billingStatus === 'trialing'
        ? `${body.trialDays}-Day Free Trial`
        : 'Pending Payment (Owner can pay & upload proof on /upgrade)';

      return {
        success: true,
        message: `Successfully onboarded '${body.name}' (${statusMsg}) · Credited to ${attributed.sellerName}. Owner ${body.contactEmail} can sign in via Google 1-Click!`,
        tenant: {
          id: newTenantId,
          slug: resolvedSlug,
          name: body.name,
          planKey: body.planKey,
          billingStatus: body.billingStatus,
          roomsCreated,
          ownerEmail: body.contactEmail,
          soldByName: attributed.sellerName,
        },
      };
    });
  }

  @Roles('owner', 'manager')
  @Post('tenants/:id/record-payment')
  async recordOfflinePayment(
    @CurrentUser() user: AuthUser,
    @Param('id') tenantId: string,
    @Body(new ZodPipe(recordOfflinePaymentSchema)) body: z.infer<typeof recordOfflinePaymentSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);

      const tenant = (
        await c.query(
          `SELECT id, slug, name, onboarded_by_seller_id as "onboardedBySellerId" FROM tenants WHERE id = $1`,
          [tenantId],
        )
      ).rows[0];
      if (!tenant) {
        throw new BadRequestException({ code: 'NOT_FOUND', message: 'Tenant not found' });
      }

      const attributed = await this.resolveAttributedSeller(
        c,
        actor,
        body.sellerId || tenant.onboardedBySellerId || undefined,
      );

      const subRow = (
        await c.query(
          `SELECT plan_key, current_period_end FROM property_subscriptions WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
          [tenantId],
        )
      ).rows[0];
      const planKey = body.planKey || subRow?.plan_key || 'growth';
      const feeMap: Record<string, number> = { starter: 1999, growth: 5999, enterprise: 19999 };
      const baseMonthly = feeMap[planKey] ?? 5999;
      const months = body.months ?? (body.billingCycle === 'annual' ? 12 : 1);
      const defaultAmount = body.billingCycle === 'annual' ? baseMonthly * 10 : baseMonthly * months;
      const amount = body.amount !== undefined ? body.amount : defaultAmount;
      const contractedMonthlyFee = body.billingCycle === 'annual' ? Math.round((amount / 12) * 100) / 100 : amount;

      const now = new Date();
      const baseDate =
        subRow?.current_period_end && new Date(subRow.current_period_end) > now
          ? new Date(subRow.current_period_end)
          : now;
      const periodEnd = new Date(baseDate);
      if (body.billingCycle === 'annual' && !body.months) {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else {
        periodEnd.setMonth(periodEnd.getMonth() + months);
      }

      await this.assertUniqueUtr(c, body.referenceNumber);

      const canInstantVerify = actor.canAutoMarkPaid;
      const invNum = `INV-${String(tenant.slug).toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;

      if (canInstantVerify) {
        await c.query(
          `UPDATE tenants
           SET status = 'active', churned_at = null, churn_reason = null, billing_cycle = $2, contracted_monthly_fee = $3
           WHERE id = $1`,
          [tenantId, body.billingCycle, contractedMonthlyFee],
        );
        await c.query(
          `UPDATE property_subscriptions
           SET plan_key = $2, status = 'active', current_period_end = $3, trial_ends_at = null
           WHERE tenant_id = $1`,
          [tenantId, planKey, periodEnd.toISOString()],
        );
        await c.query(
          `UPDATE platform_subscription_invoices
           SET status = 'paid', paid_at = $2, payment_method = $3, reference_number = coalesce($4, reference_number),
               verified_by_user_id = $5, verified_by_name = $6, verified_at = $2,
               verification_source = case when $3 = 'offline_cash' then 'cash_handover' else 'manual_hq_bank_app' end,
               cash_handover_status = case when $3 = 'offline_cash' then 'deposited_to_hq' else cash_handover_status end
           WHERE tenant_id = $1 AND status IN ('pending', 'proof_submitted')`,
          [tenantId, now.toISOString(), body.paymentMethod, body.referenceNumber || null, user.id, actor.userName],
        );
      }

      const verificationSource = canInstantVerify
        ? body.paymentMethod === 'offline_cash'
          ? 'cash_handover'
          : 'manual_hq_bank_app'
        : null;
      const cashHandoverStatus =
        body.paymentMethod === 'offline_cash'
          ? canInstantVerify
            ? 'deposited_to_hq'
            : 'with_seller'
          : 'not_applicable';

      const invRes = await c.query(
        `INSERT INTO platform_subscription_invoices (
           tenant_id, invoice_number, plan_key, amount, currency, status,
           billing_period_start, billing_period_end, paid_at, payment_method, reference_number, notes,
           proof_image_data, sold_by_seller_id, sold_by_name, submitted_by_user_id,
           verified_by_user_id, verified_by_name, verified_at, verification_source, cash_handover_status, created_at
         )
         VALUES ($1, $2, $3, $4, 'INR', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
         RETURNING id`,
        [
          tenantId,
          invNum,
          planKey,
          amount,
          canInstantVerify ? 'paid' : 'proof_submitted',
          now.toISOString().slice(0, 10),
          periodEnd.toISOString().slice(0, 10),
          canInstantVerify ? now.toISOString() : null,
          body.paymentMethod,
          body.referenceNumber || null,
          body.notes || null,
          body.proofImageData || null,
          attributed.sellerId,
          attributed.sellerName,
          user.id,
          canInstantVerify ? user.id : null,
          canInstantVerify ? actor.userName : null,
          canInstantVerify ? now.toISOString() : null,
          verificationSource,
          cashHandoverStatus,
          now.toISOString(),
        ],
      );

      if (canInstantVerify && invRes.rows[0]?.id) {
        await this.awardCommissionForInvoice(c, {
          id: invRes.rows[0].id,
          tenantId,
          amount,
          sellerId: attributed.sellerId,
          isFirstSale: false,
        });
      }

      return {
        success: true,
        invoiceNumber: invNum,
        message: canInstantVerify
          ? `Recorded & Verified ₹${amount.toLocaleString('en-IN')} (${body.paymentMethod.replace('offline_', '').toUpperCase()}) for '${tenant.name}'. Active until ${periodEnd.toISOString().slice(0, 10)}.`
          : `Payment proof of ₹${amount.toLocaleString('en-IN')} submitted for '${tenant.name}'. Awaiting HQ Founder verification to mark Paid.`,
      };
    });
  }

  // --- HQ Master Only: Verify/Reject Submitted Payment Proofs ---

  @Roles('owner')
  @Post('invoices/:id/verify')
  async verifyInvoicePayment(
    @CurrentUser() user: AuthUser,
    @Param('id') invoiceId: string,
    @Body(new ZodPipe(verifySubscriptionInvoiceSchema)) body: z.infer<typeof verifySubscriptionInvoiceSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can verify & mark invoices as Paid.');
      }

      const inv = (
        await c.query(
          `SELECT id, tenant_id as "tenantId", plan_key as "planKey", amount::float8 as amount,
                  status, billing_period_start as "billingPeriodStart", billing_period_end as "billingPeriodEnd",
                  payment_method as "paymentMethod", reference_number as "referenceNumber",
                  sold_by_seller_id as "soldBySellerId", is_first_sale as "isFirstSale",
                  invoice_number as "invoiceNumber"
           FROM platform_subscription_invoices WHERE id = $1`,
          [invoiceId],
        )
      ).rows[0];

      if (!inv) {
        throw new BadRequestException('Subscription invoice not found.');
      }
      if (inv.status === 'paid') {
        return { success: true, message: `Invoice ${inv.invoiceNumber} is already verified & paid.` };
      }

      const finalAmount = body.amountVerified !== undefined ? body.amountVerified : inv.amount;
      const now = new Date();
      const months = body.months ?? 1;
      const subRow = (
        await c.query(
          `SELECT current_period_end FROM property_subscriptions WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
          [inv.tenantId],
        )
      ).rows[0];
      const baseDate =
        subRow?.current_period_end && new Date(subRow.current_period_end) > now
          ? new Date(subRow.current_period_end)
          : now;
      const periodEnd = new Date(baseDate);
      periodEnd.setMonth(periodEnd.getMonth() + months);

      const finalRef = body.referenceNumber || inv.referenceNumber;
      await this.assertUniqueUtr(c, finalRef, invoiceId);

      await c.query(
        `UPDATE platform_subscription_invoices
         SET status = 'paid',
             amount = $2,
             payment_method = coalesce($3, payment_method),
             reference_number = coalesce($4, reference_number),
             notes = coalesce($5, notes),
             paid_at = $6,
             verified_by_user_id = $7,
             verified_by_name = $8,
             verified_at = $6,
             verification_source = coalesce(verification_source, case when coalesce($3, payment_method) = 'offline_cash' then 'cash_handover' else 'manual_hq_bank_app' end),
             cash_handover_status = case when coalesce($3, payment_method) = 'offline_cash' then 'deposited_to_hq' else cash_handover_status end,
             rejection_reason = null
         WHERE id = $1`,
        [
          invoiceId,
          finalAmount,
          body.paymentMethod || null,
          body.referenceNumber || null,
          body.notes || null,
          now.toISOString(),
          user.id,
          actor.userName,
        ],
      );

      await c.query(
        `UPDATE tenants SET status = 'active', churned_at = null, churn_reason = null, contracted_monthly_fee = $2 WHERE id = $1`,
        [inv.tenantId, finalAmount],
      );
      await c.query(
        `UPDATE property_subscriptions
         SET plan_key = $2, status = 'active', current_period_end = $3, trial_ends_at = null
         WHERE tenant_id = $1`,
        [inv.tenantId, inv.planKey, periodEnd.toISOString()],
      );

      await this.awardCommissionForInvoice(c, {
        id: inv.id,
        tenantId: inv.tenantId,
        amount: finalAmount,
        sellerId: inv.soldBySellerId || null,
        isFirstSale: Boolean(inv.isFirstSale),
      });

      return {
        success: true,
        message: `Verified & marked invoice ${inv.invoiceNumber} (₹${finalAmount.toLocaleString('en-IN')}) as PAID. Hotel activated!`,
      };
    });
  }

  @Roles('owner')
  @Post('invoices/:id/reject')
  async rejectInvoicePayment(
    @CurrentUser() user: AuthUser,
    @Param('id') invoiceId: string,
    @Body(new ZodPipe(rejectSubscriptionInvoiceSchema)) body: z.infer<typeof rejectSubscriptionInvoiceSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can reject submitted payment proofs.');
      }
      const res = await c.query(
        `UPDATE platform_subscription_invoices
         SET status = 'rejected', rejection_reason = $2, verified_by_user_id = $3, verified_by_name = $4, verified_at = now()
         WHERE id = $1 AND status != 'paid'
         RETURNING invoice_number as "invoiceNumber"`,
        [invoiceId, body.reason, user.id, actor.userName],
      );
      if (res.rowCount === 0) {
        throw new BadRequestException('Unpaid invoice not found.');
      }
      return {
        success: true,
        message: `Rejected proof for invoice ${res.rows[0].invoiceNumber}: "${body.reason}". Owner can re-submit valid proof.`,
      };
    });
  }

  // --- HQ Master Only: Bank Statement CSV Auto-Reconciler (Tamper-Proof Bank Source) ---

  @Roles('owner')
  @Post('bank-reconcile/import')
  async importBankStatement(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(importBankStatementSchema)) body: z.infer<typeof importBankStatementSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can import Bank Statements.');
      }

      const parsed = parseBankStatementCredits(body.csvText);
      if (parsed.length === 0) {
        throw new BadRequestException(
          'No valid credit rows with UTR/Reference numbers were found. Ensure CSV includes Credit amount and UTR/Narration.',
        );
      }

      let importedCount = 0;
      let skippedDuplicates = 0;
      let autoMatchedCount = 0;

      for (const row of parsed) {
        const ins = await c.query(
          `INSERT INTO platform_bank_statement_entries (txn_date, utr_number, narration, credit_amount, batch_label, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (lower(trim(utr_number))) DO NOTHING
           RETURNING id`,
          [row.txnDate, row.utrNumber, row.narration, row.creditAmount, body.batchLabel || null, user.id],
        );

        if (ins.rowCount === 0) {
          skippedDuplicates++;
          continue;
        }

        importedCount++;
        const entryId = ins.rows[0].id;

        // Auto-match against open invoices where UTR matches AND bank credit covers invoice amount
        const matchedInv = (
          await c.query(
            `SELECT id, amount::float8 as amount
             FROM platform_subscription_invoices
             WHERE status IN ('pending', 'proof_submitted', 'rejected')
               AND reference_number IS NOT NULL
               AND lower(trim(reference_number)) = lower(trim($1))
               AND amount::float8 <= $2
             LIMIT 1`,
            [row.utrNumber, row.creditAmount + 1],
          )
        ).rows[0];

        if (matchedInv) {
          await c.query(
            `UPDATE platform_bank_statement_entries SET matched_invoice_id = $2 WHERE id = $1`,
            [entryId, matchedInv.id],
          );
          await c.query(
            `UPDATE platform_subscription_invoices
             SET verification_source = 'bank_statement_csv', bank_matched_entry_id = $2
             WHERE id = $1`,
            [matchedInv.id, entryId],
          );
          autoMatchedCount++;
        }
      }

      return {
        success: true,
        importedCount,
        skippedDuplicates,
        autoMatchedCount,
        message: `Imported ${importedCount} bank credits (${skippedDuplicates} duplicate UTRs skipped). Auto-matched ${autoMatchedCount} pending hotel invoices against your Bank Statement!`,
      };
    });
  }

  @Roles('owner')
  @Post('bank-reconcile/entries/:id/claim')
  async claimBankEntry(
    @CurrentUser() user: AuthUser,
    @Param('id') entryId: string,
    @Body(new ZodPipe(claimBankEntrySchema)) body: z.infer<typeof claimBankEntrySchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can attach unclaimed bank credits to hotels.');
      }

      const entry = (
        await c.query(
          `SELECT id, txn_date, utr_number as "utrNumber", narration, credit_amount::float8 as "creditAmount",
                  matched_invoice_id as "matchedInvoiceId", claimed_tenant_id as "claimedTenantId"
           FROM platform_bank_statement_entries WHERE id = $1`,
          [entryId],
        )
      ).rows[0];
      if (!entry) throw new BadRequestException('Bank credit entry not found.');
      if (entry.matchedInvoiceId || entry.claimedTenantId) {
        throw new BadRequestException('This bank credit has already been matched or claimed.');
      }

      await this.assertUniqueUtr(c, entry.utrNumber);

      const tenant = (
        await c.query(
          `SELECT id, slug, name, onboarded_by_seller_id as "onboardedBySellerId" FROM tenants WHERE id = $1`,
          [body.tenantId],
        )
      ).rows[0];
      if (!tenant) throw new BadRequestException('Target hotel not found.');

      const attributed = await this.resolveAttributedSeller(
        c,
        actor,
        body.sellerId || tenant.onboardedBySellerId || undefined,
      );

      const subRow = (
        await c.query(
          `SELECT plan_key, current_period_end FROM property_subscriptions WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
          [tenant.id],
        )
      ).rows[0];
      const planKey = body.planKey || subRow?.plan_key || 'growth';
      const now = new Date();
      const baseDate =
        subRow?.current_period_end && new Date(subRow.current_period_end) > now
          ? new Date(subRow.current_period_end)
          : now;
      const periodEnd = new Date(baseDate);
      if (body.billingCycle === 'annual') periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      else periodEnd.setMonth(periodEnd.getMonth() + 1);

      const contractedMonthlyFee =
        body.billingCycle === 'annual' ? Math.round((entry.creditAmount / 12) * 100) / 100 : entry.creditAmount;

      await c.query(
        `UPDATE tenants SET status = 'active', churned_at = null, churn_reason = null, billing_cycle = $2, contracted_monthly_fee = $3 WHERE id = $1`,
        [tenant.id, body.billingCycle, contractedMonthlyFee],
      );
      await c.query(
        `UPDATE property_subscriptions SET plan_key = $2, status = 'active', current_period_end = $3, trial_ends_at = null WHERE tenant_id = $1`,
        [tenant.id, planKey, periodEnd.toISOString()],
      );

      const invNum = `INV-${String(tenant.slug).toUpperCase()}-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;
      const invRes = await c.query(
        `INSERT INTO platform_subscription_invoices (
           tenant_id, invoice_number, plan_key, amount, currency, status,
           billing_period_start, billing_period_end, paid_at, payment_method, reference_number, notes,
           sold_by_seller_id, sold_by_name, submitted_by_user_id, verified_by_user_id, verified_by_name, verified_at,
           verification_source, bank_matched_entry_id, created_at
         )
         VALUES ($1, $2, $3, $4, 'INR', 'paid', $5, $6, $7, 'offline_bank_transfer', $8, $9, $10, $11, $12, $12, $13, $7, 'bank_statement_csv', $14, $7)
         RETURNING id`,
        [
          tenant.id,
          invNum,
          planKey,
          entry.creditAmount,
          now.toISOString().slice(0, 10),
          periodEnd.toISOString().slice(0, 10),
          now.toISOString(),
          entry.utrNumber,
          `Bank Statement Match: ${entry.narration}`,
          attributed.sellerId,
          attributed.sellerName,
          user.id,
          actor.userName,
          entry.id,
        ],
      );

      await c.query(
        `UPDATE platform_bank_statement_entries
         SET matched_invoice_id = $2, claimed_tenant_id = $3
         WHERE id = $1`,
        [entry.id, invRes.rows[0].id, tenant.id],
      );

      await this.awardCommissionForInvoice(c, {
        id: invRes.rows[0].id,
        tenantId: tenant.id,
        amount: entry.creditAmount,
        sellerId: attributed.sellerId,
        isFirstSale: false,
      });

      return {
        success: true,
        message: `Bank credit ₹${entry.creditAmount.toLocaleString('en-IN')} (UTR: ${entry.utrNumber}) attached to '${tenant.name}' & marked PAID.`,
      };
    });
  }

  // --- HQ Master Only: Seller Account & Commission Management ---

  @Roles('owner')
  @Post('sellers')
  async createSeller(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createPlatformSellerSchema)) body: z.infer<typeof createPlatformSellerSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can create or manage seller accounts.');
      }

      if ((body.accountMode === 'dedicated' || body.accountMode === 'shared_login') && !body.email) {
        throw new BadRequestException('Email is required so this Seller / Shared Login can sign in with Google 1-Click.');
      }

      let linkedUserId: string | null = null;
      if (body.email) {
        const cleanEmail = body.email.toLowerCase().trim();
        const existingU = (
          await c.query(`SELECT id FROM users WHERE tenant_id = $1 AND lower(trim(email)) = $2`, [
            actor.hqTenantId,
            cleanEmail,
          ])
        ).rows[0];

        if (existingU) {
          linkedUserId = existingU.id;
        } else {
          const pwHash = await hash(body.password || randomBytes(24).toString('hex'), 10);
          const insertedU = (
            await c.query(
              `INSERT INTO users (tenant_id, email, password_hash, full_name, role)
               VALUES ($1, $2, $3, $4, 'manager')
               RETURNING id`,
              [actor.hqTenantId, cleanEmail, pwHash, body.fullName],
            )
          ).rows[0];
          linkedUserId = insertedU.id;
        }

        const hqProp = (
          await c.query(`SELECT id FROM properties WHERE tenant_id = $1 ORDER BY is_default DESC, created_at ASC LIMIT 1`, [
            actor.hqTenantId,
          ])
        ).rows[0];
        if (hqProp) {
          await c.query(
            `INSERT INTO property_users (tenant_id, property_id, user_id, role, department, shift, invited_by)
             VALUES ($1, $2, $3, 'manager', 'Sales & Onboarding', 'General', $4)
             ON CONFLICT (tenant_id, property_id, user_id) DO NOTHING`,
            [actor.hqTenantId, hqProp.id, linkedUserId, user.id],
          );
        }
      }

      const sellerRes = await c.query(
        `INSERT INTO platform_sellers (
           user_id, full_name, email, phone, account_mode, can_auto_mark_paid,
           commission_type, commission_value, renewal_commission_percent, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, full_name as "fullName", email, account_mode as "accountMode"`,
        [
          linkedUserId,
          body.fullName,
          body.email || null,
          body.phone || null,
          body.accountMode,
          body.canAutoMarkPaid,
          body.commissionType,
          body.commissionValue,
          body.renewalCommissionPercent,
          user.id,
        ],
      );

      return {
        success: true,
        seller: sellerRes.rows[0],
        message:
          body.accountMode === 'shared_roster'
            ? `Added '${body.fullName}' to the Seller Directory (selectable from General Seller Login or HQ).`
            : `Created login for '${body.fullName}' (${body.email}). They can now sign in via Google 1-Click!`,
      };
    });
  }

  @Roles('owner')
  @Patch('sellers/:id')
  async updateSeller(
    @CurrentUser() user: AuthUser,
    @Param('id') sellerId: string,
    @Body(new ZodPipe(updatePlatformSellerSchema)) body: z.infer<typeof updatePlatformSellerSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can edit seller permissions or commission rates.');
      }

      const res = await c.query(
        `UPDATE platform_sellers
         SET full_name = coalesce($2, full_name),
             phone = case when $3::text is not null then $3 else phone end,
             can_auto_mark_paid = coalesce($4, can_auto_mark_paid),
             commission_type = coalesce($5, commission_type),
             commission_value = coalesce($6, commission_value),
             renewal_commission_percent = coalesce($7, renewal_commission_percent),
             is_active = coalesce($8, is_active)
         WHERE id = $1
         RETURNING id, full_name as "fullName"`,
        [
          sellerId,
          body.fullName ?? null,
          body.phone ?? null,
          body.canAutoMarkPaid ?? null,
          body.commissionType ?? null,
          body.commissionValue ?? null,
          body.renewalCommissionPercent ?? null,
          body.isActive ?? null,
        ],
      );
      if (res.rowCount === 0) {
        throw new BadRequestException('Seller not found.');
      }
      return { success: true, message: `Updated seller profile for ${res.rows[0].fullName}.` };
    });
  }

  @Roles('owner')
  @Post('commissions/:id/mark-paid')
  async markCommissionPaid(
    @CurrentUser() user: AuthUser,
    @Param('id') commissionId: string,
    @Body(new ZodPipe(markCommissionPaidSchema)) body: z.infer<typeof markCommissionPaidSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can record commission payouts.');
      }
      const res = await c.query(
        `UPDATE platform_commissions
         SET status = 'paid', payout_reference = $2, payout_notes = $3, paid_at = now(), paid_by = $4
         WHERE id = $1 AND status = 'earned'
         RETURNING commission_amount::float8 as amount`,
        [commissionId, body.payoutReference, body.payoutNotes || null, user.id],
      );
      if (res.rowCount === 0) {
        throw new BadRequestException('Earned commission record not found or already paid.');
      }
      return {
        success: true,
        message: `Marked commission of ₹${Number(res.rows[0].amount).toLocaleString('en-IN')} as Paid (Ref: ${body.payoutReference}).`,
      };
    });
  }

  @Roles('owner', 'manager')
  @Post('onboard-requests/:id/reject')
  async rejectOnboardRequest(@CurrentUser() user: AuthUser, @Param('id') requestId: string) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can reject incoming onboarding requests.');
      }
      const res = await c.query(
        `UPDATE hotel_onboarding_requests
         SET status = 'rejected', reviewed_by = $2, reviewed_at = now()
         WHERE id = $1 AND status = 'pending'
         RETURNING id`,
        [requestId, user.id],
      );
      if (res.rowCount === 0) {
        throw new BadRequestException({ code: 'NOT_FOUND', message: 'Pending request not found' });
      }
      return { success: true, message: 'Onboarding request marked as rejected.' };
    });
  }

  @Roles('owner')
  @Patch('tenants/:id/status')
  async updateTenantStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') tenantId: string,
    @Body(new ZodPipe(updateTenantStatusSchema)) body: z.infer<typeof updateTenantStatusSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can suspend or reactivate client hotels.');
      }
      const churnedAt = body.status === 'suspended' ? new Date().toISOString() : null;
      const res = await c.query(
        `UPDATE tenants
         SET status = $2,
             churn_reason = case when $2 = 'suspended' then coalesce($3, 'Suspended by platform administrator') else null end,
             churned_at = $4
         WHERE id = $1
         RETURNING id, slug, name, status, churn_reason as "churnReason"`,
        [tenantId, body.status, body.churnReason ?? null, churnedAt],
      );

      if (res.rowCount === 0) {
        throw new BadRequestException({ code: 'NOT_FOUND', message: 'Tenant not found' });
      }

      // Also sync property subscriptions status
      const subStatus = body.status === 'active' ? 'active' : 'canceled';
      await c.query(
        `UPDATE property_subscriptions SET status = $2 WHERE tenant_id = $1`,
        [tenantId, subStatus],
      );

      return { success: true, tenant: res.rows[0] };
    });
  }

  @Roles('owner')
  @Patch('tenants/:id/plan')
  async updateTenantPlan(
    @CurrentUser() user: AuthUser,
    @Param('id') tenantId: string,
    @Body(new ZodPipe(updateTenantPlanSchema)) body: z.infer<typeof updateTenantPlanSchema>,
  ) {
    return this.db.withTenant(user.tenantId, null, async (c) => {
      const actor = await this.ensurePlatformAuthorized(c, user);
      if (!actor.isMasterFounder) {
        throw new ForbiddenException('Only Master HQ Founder can override client subscription tiers.');
      }
      await c.query(
        `UPDATE property_subscriptions SET plan_key = $2 WHERE tenant_id = $1`,
        [tenantId, body.planKey],
      );

      return { success: true, message: `Successfully updated plan to ${body.planKey}` };
    });
  }
}
