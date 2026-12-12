import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  CollectGroupPaymentInput,
  CreateBillingGroupInput,
  FEATURES,
  LinkGroupReservationsInput,
  PERMISSIONS,
  collectGroupPaymentSchema,
  createBillingGroupSchema,
  linkGroupReservationsSchema,
} from '@erp/shared';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { ZodPipe } from '../common/zod.pipe';
import { DbService } from '../db/db.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { RequireFeature } from '../entitlements/require-feature';
import { PaymentEventsService } from './payment-events.service';

@Controller('hotel/billing-groups')
@RequireFeature(FEATURES.HOTEL_BILLING)
export class GroupsBillingController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly paymentEvents: PaymentEventsService,
  ) {}

  @Get()
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async list(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const groups = (
        await c.query(
          `SELECT bg.id, bg.name, bg.group_type AS "groupType", bg.host_name AS "hostName",
                  bg.host_phone AS "hostPhone", bg.host_email AS "hostEmail",
                  bg.host_gstin AS "hostGstin", bg.company_name AS "companyName",
                  bg.billing_scope AS "billingScope", bg.status, bg.notes,
                  bg.created_at AS "createdAt",
                  count(DISTINCT r.id)::int AS "roomCount",
                  coalesce((
                    SELECT sum(rf.total)
                    FROM reservation_folios rf
                    JOIN reservations r2 ON r2.id = rf.reservation_id
                    WHERE r2.billing_group_id = bg.id AND rf.status <> 'void'
                  ), 0)::float8 AS "totalBilled",
                  coalesce((
                    SELECT sum(fp.amount)
                    FROM folio_payments fp
                    JOIN reservation_folios rf ON rf.id = fp.folio_id
                    JOIN reservations r2 ON r2.id = rf.reservation_id
                    WHERE r2.billing_group_id = bg.id AND fp.status = 'captured'
                  ), 0)::float8 AS "totalPaid"
           FROM billing_groups bg
           LEFT JOIN reservations r ON r.billing_group_id = bg.id AND r.status <> 'cancelled'
           WHERE bg.property_id = $1
           GROUP BY bg.id
           ORDER BY bg.created_at DESC
           LIMIT 100`,
          [user.propertyId],
        )
      ).rows;

      return groups.map((g: any) => ({
        ...g,
        balanceDue: Math.max(0, Math.round((Number(g.totalBilled) - Number(g.totalPaid)) * 100) / 100),
      }));
    });
  }

  @Get(':id')
  @RequirePermission(PERMISSIONS.BILLING_READ)
  async getOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const group = (
        await c.query(
          `SELECT id, name, group_type AS "groupType", host_name AS "hostName",
                  host_phone AS "hostPhone", host_email AS "hostEmail",
                  host_gstin AS "hostGstin", company_name AS "companyName",
                  billing_scope AS "billingScope", status, notes, created_at AS "createdAt"
           FROM billing_groups
           WHERE id = $1 AND property_id = $2`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!group) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Billing group not found' });

      const rooms = (
        await c.query(
          `SELECT r.id AS "reservationId", r.status AS "reservationStatus",
                  r.check_in::text AS "checkIn", r.check_out::text AS "checkOut",
                  ro.number AS "roomNumber", rt.name AS "roomTypeName",
                  p.full_name AS "guestName", p.phone AS "guestPhone",
                  rf.id AS "folioId", rf.status AS "folioStatus",
                  coalesce(rf.subtotal, 0)::float8 AS subtotal,
                  coalesce(rf.tax_total, 0)::float8 AS "taxTotal",
                  coalesce(rf.total, 0)::float8 AS total,
                  coalesce((
                    SELECT sum(fp.amount) FROM folio_payments fp
                    WHERE fp.folio_id = rf.id AND fp.status = 'captured'
                  ), 0)::float8 AS "paidTotal"
           FROM reservations r
           JOIN rooms ro ON ro.id = r.room_id
           JOIN room_types rt ON rt.id = ro.room_type_id
           JOIN guests g ON g.id = r.guest_id
           JOIN parties p ON p.id = g.party_id
           LEFT JOIN reservation_folios rf ON rf.reservation_id = r.id
           WHERE r.billing_group_id = $1 AND r.property_id = $2 AND r.status <> 'cancelled'
           ORDER BY ro.number ASC`,
          [id, user.propertyId],
        )
      ).rows.map((row: any) => ({
        ...row,
        balanceDue: Math.max(0, Math.round((Number(row.total) - Number(row.paidTotal)) * 100) / 100),
      }));

      const payments = (
        await c.query(
          `SELECT fp.id, fp.folio_id AS "folioId", ro.number AS "roomNumber",
                  fp.amount::float8, fp.method, fp.reference, fp.status,
                  coalesce(fp.payer_name, p.full_name) AS "payerName",
                  fp.payer_phone AS "payerPhone", fp.payment_batch_id AS "paymentBatchId",
                  fp.gateway_provider AS "gatewayProvider", fp.created_at AS "createdAt"
           FROM folio_payments fp
           JOIN reservation_folios rf ON rf.id = fp.folio_id
           JOIN reservations r ON r.id = rf.reservation_id
           JOIN rooms ro ON ro.id = r.room_id
           LEFT JOIN guests g ON g.id = fp.payer_guest_id
           LEFT JOIN parties p ON p.id = g.party_id
           WHERE r.billing_group_id = $1 AND fp.status = 'captured'
           ORDER BY fp.created_at DESC
           LIMIT 200`,
          [id],
        )
      ).rows;

      const totalBilled = rooms.reduce((s: number, r: any) => s + Number(r.total), 0);
      const totalPaid = rooms.reduce((s: number, r: any) => s + Number(r.paidTotal), 0);
      const balanceDue = Math.max(0, Math.round((totalBilled - totalPaid) * 100) / 100);

      return {
        group,
        summary: {
          roomCount: rooms.length,
          totalBilled: Math.round(totalBilled * 100) / 100,
          totalPaid: Math.round(totalPaid * 100) / 100,
          balanceDue,
        },
        rooms,
        payments,
      };
    });
  }

  @Post()
  @RequirePermission(PERMISSIONS.BILLING_CHARGE_POST)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createBillingGroupSchema)) b: CreateBillingGroupInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const group = (
        await c.query(
          `INSERT INTO billing_groups (
             tenant_id, property_id, name, group_type, host_name, host_phone, host_email,
             host_gstin, company_name, billing_scope, notes
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING id, name, group_type AS "groupType", host_name AS "hostName",
                     billing_scope AS "billingScope", status`,
          [
            user.tenantId,
            user.propertyId,
            b.name,
            b.groupType,
            b.hostName,
            b.hostPhone ?? null,
            b.hostEmail ?? null,
            b.hostGstin?.toUpperCase() || null,
            b.companyName ?? null,
            b.billingScope,
            b.notes ?? null,
          ],
        )
      ).rows[0];

      if (b.reservationIds.length > 0) {
        await c.query(
          `UPDATE reservations
           SET billing_group_id = $1, updated_at = now()
           WHERE id = ANY($2::uuid[]) AND property_id = $3 AND status <> 'cancelled'`,
          [group.id, b.reservationIds, user.propertyId],
        );
      }

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'billing_group.create',
        entity: 'billing_group',
        entityId: group.id,
        meta: { name: b.name, reservationCount: b.reservationIds.length },
      });

      return group;
    });
  }

  @Post(':id/link-reservations')
  @RequirePermission(PERMISSIONS.BILLING_CHARGE_POST)
  async linkReservations(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(linkGroupReservationsSchema)) b: LinkGroupReservationsInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const group = (
        await c.query(`SELECT id FROM billing_groups WHERE id = $1 AND property_id = $2`, [id, user.propertyId])
      ).rows[0];
      if (!group) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Billing group not found' });

      const updated = await c.query(
        `UPDATE reservations
         SET billing_group_id = $1, updated_at = now()
         WHERE id = ANY($2::uuid[]) AND property_id = $3 AND status <> 'cancelled'`,
        [id, b.reservationIds, user.propertyId],
      );

      await this.audit.log(c, {
        tenantId: user.tenantId,
        userId: user.id,
        action: 'billing_group.link_rooms',
        entity: 'billing_group',
        entityId: id,
        meta: { reservationIds: b.reservationIds, linkedCount: updated.rowCount },
      });

      return { success: true, linkedCount: updated.rowCount ?? 0 };
    });
  }

  @Post(':id/unlink-reservation/:reservationId')
  @RequirePermission(PERMISSIONS.BILLING_CHARGE_POST)
  async unlinkReservation(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('reservationId', ParseUUIDPipe) reservationId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await c.query(
        `UPDATE reservations SET billing_group_id = null, updated_at = now()
         WHERE id = $1 AND billing_group_id = $2 AND property_id = $3`,
        [reservationId, id, user.propertyId],
      );
      return { success: true };
    });
  }

  /**
   * Multi-Payer, Multi-Room Settlement:
   * Allocates 1..N tenders (e.g. Payer 1 QR ₹25k + Payer 2 Card ₹20k + Cash ₹10k)
   * atomically across linked group folios so every room's ledger & GST stays exact.
   */
  @Post(':id/settle')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async settleGroup(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(collectGroupPaymentSchema)) b: CollectGroupPaymentInput,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return this.settleGroupTx(c, user, id, b);
    });
  }

  private async settleGroupTx(
    c: any,
    user: AuthUser,
    id: string,
    b: CollectGroupPaymentInput,
  ) {
    const group = (
      await c.query(`SELECT id, name, host_name FROM billing_groups WHERE id = $1 AND property_id = $2 FOR UPDATE`, [
        id,
        user.propertyId,
      ])
    ).rows[0];
    if (!group) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Billing group not found' });

    const targetRows = (
      await c.query(
        `SELECT rf.id AS "folioId", rf.total::float8, rf.status AS "folioStatus",
                r.id AS "reservationId", ro.number AS "roomNumber",
                coalesce((SELECT sum(fp.amount) FROM folio_payments fp WHERE fp.folio_id = rf.id AND fp.status = 'captured'), 0)::float8 AS "paidTotal"
         FROM reservations r
         JOIN rooms ro ON ro.id = r.room_id
         JOIN reservation_folios rf ON rf.reservation_id = r.id
         WHERE r.billing_group_id = $1
           AND r.property_id = $2
           AND r.status <> 'cancelled'
           AND rf.status <> 'void'
           AND ($3::uuid[] IS NULL OR r.id = ANY($3::uuid[]))
         ORDER BY ro.number ASC
         FOR UPDATE OF rf`,
        [id, user.propertyId, b.reservationIds?.length ? b.reservationIds : null],
      )
    ).rows;

    if (targetRows.length === 0) {
      throw new BadRequestException({ code: 'NO_GROUP_ROOMS', message: 'Link at least one room to this group before collecting payment.' });
    }

      const folios = targetRows.map((row: any) => ({
        folioId: row.folioId as string,
        roomNumber: row.roomNumber as string,
        total: Number(row.total),
        paid: Number(row.paidTotal),
        remaining: Math.max(0, Math.round((Number(row.total) - Number(row.paidTotal)) * 100) / 100),
      }));

      const paymentBatchId = randomUUID();
      const recordedPayments: any[] = [];
      const emittedEvents: any[] = [];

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
            await c.query(
              `SELECT id, credit_limit, current_balance FROM corporate_accounts WHERE id = $1 FOR UPDATE`,
              [tender.corporateAccountId],
            )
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

        let amountLeftToAllocate = Math.round(Number(tender.amount) * 100) / 100;
        const allocations: { folioIdx: number; amount: number }[] = [];

        for (let i = 0; i < folios.length && amountLeftToAllocate > 0.009; i++) {
          if (folios[i].remaining <= 0) continue;
          const alloc = Math.min(amountLeftToAllocate, folios[i].remaining);
          allocations.push({ folioIdx: i, amount: Math.round(alloc * 100) / 100 });
          folios[i].remaining = Math.max(0, Math.round((folios[i].remaining - alloc) * 100) / 100);
          folios[i].paid = Math.round((folios[i].paid + alloc) * 100) / 100;
          amountLeftToAllocate = Math.max(0, Math.round((amountLeftToAllocate - alloc) * 100) / 100);
        }

        // If tender includes an advance/excess beyond remaining balances, post remainder to first folio
        if (amountLeftToAllocate > 0.009) {
          const idx = 0;
          allocations.push({ folioIdx: idx, amount: amountLeftToAllocate });
          folios[idx].paid = Math.round((folios[idx].paid + amountLeftToAllocate) * 100) / 100;
        }

        for (const alloc of allocations) {
          const targetFolio = folios[alloc.folioIdx];
          const pRow = (
            await c.query(
              `INSERT INTO folio_payments (
                 tenant_id, property_id, folio_id, amount, method, reference,
                 payer_name, payer_phone, corporate_account_id, pan_number, notes,
                 status, received_by, payment_batch_id, pos_terminal_id, gateway_provider
               )
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'captured', $12, $13, $14, $15)
               RETURNING id, folio_id AS "folioId", amount::float8, method, reference, payer_name AS "payerName", created_at AS "createdAt"`,
              [
                user.tenantId,
                user.propertyId,
                targetFolio.folioId,
                alloc.amount,
                tender.method,
                tender.reference ?? tender.bankRrn ?? null,
                tender.payerName?.trim() || group.host_name,
                tender.payerPhone?.trim() || null,
                tender.corporateAccountId ?? null,
                tender.panNumber ?? null,
                tender.notes ?? `Group Settlement: ${group.name} (Room ${targetFolio.roomNumber})`,
                user.id,
                paymentBatchId,
                tender.posTerminalId ?? null,
                tender.gatewayProvider ?? null,
              ],
            )
          ).rows[0];

          const nextStatus = targetFolio.paid >= targetFolio.total ? 'paid' : 'part_paid';
          await c.query(`UPDATE reservation_folios SET status = $2, updated_at = now() WHERE id = $1`, [
            targetFolio.folioId,
            nextStatus,
          ]);

          recordedPayments.push({ ...pRow, roomNumber: targetFolio.roomNumber });
          emittedEvents.push({
            tenantId: user.tenantId,
            propertyId: user.propertyId,
            folioId: targetFolio.folioId,
            paymentId: pRow.id,
            amount: Number(pRow.amount),
            method: pRow.method,
            reference: pRow.reference || undefined,
            balanceDue: targetFolio.remaining,
            payerName: pRow.payerName || undefined,
            timestamp: new Date().toISOString(),
          });
        }
      }

    // Recompute full group remaining balance across ALL non-cancelled group rooms (even if filtered by reservationIds)
    const fullGroupRow = (
      await c.query(
        `SELECT coalesce(sum(greatest(0, rf.total - coalesce((
                  SELECT sum(fp.amount) FROM folio_payments fp
                  WHERE fp.folio_id = rf.id AND fp.status = 'captured'
                ), 0))), 0)::float8 AS remaining
         FROM reservations r
         JOIN reservation_folios rf ON rf.reservation_id = r.id
         WHERE r.billing_group_id = $1 AND r.property_id = $2 AND r.status <> 'cancelled' AND rf.status <> 'void'`,
        [id, user.propertyId],
      )
    ).rows[0];
    const groupRemaining = Number(fullGroupRow?.remaining ?? 0);

    await c.query(
      `UPDATE billing_groups SET status = $2, updated_at = now() WHERE id = $1`,
      [id, groupRemaining <= 0.01 ? 'settled' : 'active'],
    );

    await this.audit.log(c, {
      tenantId: user.tenantId,
      userId: user.id,
      action: 'billing_group.settle',
      entity: 'billing_group',
      entityId: id,
      meta: { paymentBatchId, tenderCount: b.tenders.length, totalPaymentsCreated: recordedPayments.length },
    });

    for (const ev of emittedEvents) {
      this.paymentEvents.emitPayment(ev);
    }

    return {
      success: true,
      paymentBatchId,
      payments: recordedPayments,
      groupRemainingBalance: Math.round(groupRemaining * 100) / 100,
    };
  }

  /**
   * 1-Click claim an incoming standalone QR Box / Soundbox webhook receipt across all rooms in a group.
   */
  @Post(':id/claim-receipt/:receiptId')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async claimReceiptToGroup(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const receipt = (
        await c.query(
          `SELECT id, provider, method, amount::float8, utr_or_rrn AS "utrOrRrn",
                  payer_name AS "payerName", pos_terminal_id AS "posTerminalId", status
           FROM unmatched_payment_receipts
           WHERE id = $1 AND property_id = $2 FOR UPDATE`,
          [receiptId, user.propertyId],
        )
      ).rows[0];
      if (!receipt) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Incoming receipt not found' });
      if (receipt.status !== 'unclaimed') {
        throw new BadRequestException({ code: 'ALREADY_CLAIMED', message: 'This receipt has already been claimed or dismissed.' });
      }

      const settled = await this.settleGroupTx(c, user, id, {
        tenders: [
          {
            method: (receipt.method as any) || 'qr_box',
            amount: Number(receipt.amount),
            reference: receipt.utrOrRrn ?? undefined,
            payerName: receipt.payerName ?? undefined,
            posTerminalId: receipt.posTerminalId ?? undefined,
            gatewayProvider: receipt.provider,
            notes: `Claimed standalone ${receipt.provider} receipt`,
          },
        ],
        allocationStrategy: 'sequential',
      });

      await c.query(
        `UPDATE unmatched_payment_receipts
         SET status = 'claimed', claimed_group_id = $2, claimed_by = $3, claimed_at = now()
         WHERE id = $1`,
        [receiptId, id, user.id],
      );

      return settled;
    });
  }
}
