import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PERMISSIONS } from '@erp/shared';
import { AuthUser, CurrentUser } from '../common/current-user';
import { DbService } from '../db/db.service';
import { RequirePermission } from '../common/permission-guard';
import { Roles } from '../common/roles';
import { postGlJournal } from './folio-sync';

const DEFAULT_EXPENSE_GL_BY_CODE: Record<string, string> = {
  KITCHEN_PERISHABLES: '5010',
  DIESEL_GENSET: '5020',
  MUNICIPAL_UTILITIES: '5020',
  PROPERTY_REPAIRS: '5030',
  STAFF_WELFARE: '5040',
  GUEST_LAUNDRY: '5050',
  FRONT_DESK_SUPPLIES: '5060',
  OTHER: '5030',
};

@Controller('hotel/expenses')
export class ExpensesController {
  constructor(private readonly db: DbService) {}

  @Get()
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getExpenses(
    @CurrentUser() user: AuthUser,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('category') category?: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      let query = `
        select id, voucher_number as "voucherNumber", category,
               amount::float8 as amount, payment_mode as "paymentMode",
               paid_to as "paidTo", invoice_ref as "invoiceRef",
               receipt_url as "receiptUrl", notes, logged_by as "loggedBy",
               expense_date as "expenseDate", created_at as "createdAt"
        from hotel_expenses
        where property_id = $1
      `;
      const params: any[] = [user.propertyId];

      const actorRoles = user.roles ?? [user.role];
      const isPrivileged = actorRoles.some((r) => ['owner', 'accountant', 'manager', 'night_auditor'].includes(r));
      // Role-Based Privacy: Pure frontdesk only sees today's shift vouchers, never historical expenses
      if (!isPrivileged && actorRoles.includes('frontdesk')) {
        query += ` and expense_date = current_date`;
      } else {
        if (startDate) {
          params.push(startDate);
          query += ` and expense_date >= $${params.length}`;
        }
        if (endDate) {
          params.push(endDate);
          query += ` and expense_date <= $${params.length}`;
        }
      }
      if (category && category !== 'ALL') {
        params.push(category);
        query += ` and category = $${params.length}`;
      }

      query += ` order by expense_date desc, created_at desc limit 200`;

      const res = await c.query(query, params);
      return res.rows;
    });
  }

  private async computeTodayDrawerMetrics(c: any, tenantId: string, propertyId: string) {
    // 1. Positive cash inflows collected today across room folios (excl. refunds), POS & banquet advances
    const folioCashInRes = await c.query(
      `select coalesce(sum(case when amount > 0 then amount else 0 end), 0)::float8 as "folioCashIn",
              coalesce(abs(sum(case when amount < 0 then amount else 0 end)), 0)::float8 as "guestCashRefunds"
       from folio_payments
       where tenant_id = $1 and property_id = $2 and method = 'cash' and status = 'captured'
         and created_at::date = current_date`,
      [tenantId, propertyId],
    );
    const posCashRes = await c.query(
      `select coalesce(sum(total_amount), 0)::float8 as "posCashIn"
       from kot_orders
       where tenant_id = $1 and property_id = $2
         and status = 'settled' and payment_status = 'paid_direct' and payment_method = 'cash'
         and coalesce(settled_at, updated_at, created_at)::date = current_date`,
      [tenantId, propertyId],
    );
    let banquetCashIn = 0;
    try {
      const bqtCashRes = await c.query(
        `select coalesce(sum(advance_paid), 0)::float8 as "bqtCashIn"
         from banquet_bookings
         where tenant_id = $1 and property_id = $2
           and status <> 'CANCELLED' and coalesce(advance_payment_mode, 'cash') = 'cash'
           and created_at::date = current_date`,
        [tenantId, propertyId],
      );
      banquetCashIn = Number(bqtCashRes.rows[0]?.bqtCashIn ?? 0);
    } catch (err: any) {
      if (err?.code !== '42703') throw err;
    }

    const totalCashIn =
      Math.round(
        (Number(folioCashInRes.rows[0]?.folioCashIn ?? 0) +
          Number(posCashRes.rows[0]?.posCashIn ?? 0) +
          banquetCashIn) *
          100,
      ) / 100;
    const guestCashRefundsToday = Math.round(Number(folioCashInRes.rows[0]?.guestCashRefunds ?? 0) * 100) / 100;

    // 2. Total petty cash payouts from front desk drawer today
    const cashOutRes = await c.query(
      `select coalesce(sum(amount), 0)::float8 as "totalCashOut",
              count(id)::int as "voucherCount"
       from hotel_expenses
       where property_id = $1 and payment_mode = 'CASH_DRAWER'
         and expense_date = current_date`,
      [propertyId],
    );
    const totalCashOut = Number(cashOutRes.rows[0]?.totalCashOut ?? 0);
    const voucherCount = Number(cashOutRes.rows[0]?.voucherCount ?? 0);

    // 3. Approved cash drops handed over to Bank/Safe today reduce physical drawer cash
    let totalDepositedToday = 0;
    let pendingDropsAmount = 0;
    let pendingDropsCount = 0;
    try {
      const dropRes = await c.query(
        `select coalesce(sum(case when status = 'DEPOSITED' and deposit_date = current_date then amount else 0 end), 0)::float8 as "depositedToday",
                coalesce(sum(case when status = 'PENDING_APPROVAL' then amount else 0 end), 0)::float8 as "pendingAmount",
                count(*) filter (where status = 'PENDING_APPROVAL')::int as "pendingCount"
         from cash_deposits
         where tenant_id = $1 and property_id = $2`,
        [tenantId, propertyId],
      );
      totalDepositedToday = Number(dropRes.rows[0]?.depositedToday ?? 0);
      pendingDropsAmount = Number(dropRes.rows[0]?.pendingAmount ?? 0);
      pendingDropsCount = Number(dropRes.rows[0]?.pendingCount ?? 0);
    } catch (err: any) {
      if (err?.code !== '42P01') throw err;
    }

    // 4. Daily Opening Float + Approved Mid-Day Float Top-Ups
    let drawerSession: any = null;
    let openingFloat = 0;
    let floatAddedToday = 0;
    let pendingFloatAmount = 0;
    let pendingFloatCount = 0;
    try {
      const dRes = await c.query(
        `select id, drawer_date::text as "drawerDate", opening_float::float8 as "openingFloat",
                carried_from_date::text as "carriedFromDate", opened_by_name as "openedByName",
                opened_at as "openedAt", status,
                closing_counted_cash::float8 as "closingCountedCash",
                expected_closing_cash::float8 as "expectedClosingCash",
                variance_amount::float8 as "varianceAmount",
                closing_notes as "closingNotes", closed_by_name as "closedByName", closed_at as "closedAt"
         from frontdesk_cash_drawers
         where tenant_id = $1 and property_id = $2 and drawer_date = current_date
         limit 1`,
        [tenantId, propertyId],
      );
      drawerSession = dRes.rows[0] ?? null;
      openingFloat = Number(drawerSession?.openingFloat ?? 0);

      const mRes = await c.query(
        `select coalesce(sum(case when movement_type = 'FLOAT_TOP_UP' and status = 'APPROVED' and drawer_date = current_date then amount else 0 end), 0)::float8 as "floatAddedToday",
                coalesce(sum(case when status = 'PENDING_APPROVAL' then amount else 0 end), 0)::float8 as "pendingFloatAmount",
                count(*) filter (where status = 'PENDING_APPROVAL')::int as "pendingFloatCount"
         from cash_drawer_movements
         where tenant_id = $1 and property_id = $2`,
        [tenantId, propertyId],
      );
      floatAddedToday = Number(mRes.rows[0]?.floatAddedToday ?? 0);
      pendingFloatAmount = Number(mRes.rows[0]?.pendingFloatAmount ?? 0);
      pendingFloatCount = Number(mRes.rows[0]?.pendingFloatCount ?? 0);
    } catch (err: any) {
      if (err?.code !== '42P01') throw err;
    }

    const netDrawerCash =
      Math.round(
        (openingFloat + floatAddedToday + totalCashIn - guestCashRefundsToday - totalCashOut - totalDepositedToday) *
          100,
      ) / 100;

    return {
      totalCashIn,
      guestCashRefundsToday,
      totalCashOut,
      voucherCount,
      totalDepositedToday,
      pendingDropsAmount,
      pendingDropsCount,
      openingFloat,
      floatAddedToday,
      pendingFloatAmount,
      pendingFloatCount,
      netDrawerCash,
      drawerSession,
    };
  }

  @Get('cash-summary')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getCashSummary(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const m = await this.computeTodayDrawerMetrics(c, user.tenantId, user.propertyId);
      const isPrivileged = user.role === 'owner' || user.role === 'accountant' || user.role === 'manager';

      const monthBreakdown = isPrivileged
        ? (
            await c.query(
              `select category,
                      coalesce(sum(amount), 0)::float8 as total,
                      count(id)::int as count
               from hotel_expenses
               where property_id = $1
                 and date_trunc('month', expense_date) = date_trunc('month', current_date)
               group by category
               order by total desc`,
              [user.propertyId],
            )
          ).rows
        : [];

      // Option A Strict Blind Drawer: Front Desk NEVER sees totalCashIn, netDrawerCash, expectedClosingCash, or varianceAmount
      const safeDrawer = m.drawerSession
        ? {
            id: m.drawerSession.id,
            drawerDate: m.drawerSession.drawerDate,
            openingFloat: m.drawerSession.openingFloat,
            openedByName: m.drawerSession.openedByName,
            openedAt: m.drawerSession.openedAt,
            status: m.drawerSession.status,
            closingCountedCash: m.drawerSession.closingCountedCash,
            expectedClosingCash: isPrivileged ? m.drawerSession.expectedClosingCash : null,
            varianceAmount: isPrivileged ? m.drawerSession.varianceAmount : null,
            closingNotes: m.drawerSession.closingNotes,
            closedByName: m.drawerSession.closedByName,
            closedAt: m.drawerSession.closedAt,
          }
        : null;

      return {
        today: {
          openingFloat: m.openingFloat,
          floatAddedToday: m.floatAddedToday,
          pendingFloatAmount: m.pendingFloatAmount,
          pendingFloatCount: m.pendingFloatCount,
          totalCashIn: isPrivileged ? m.totalCashIn : 0,
          guestCashRefundsToday: m.guestCashRefundsToday,
          totalCashOut: m.totalCashOut,
          totalDepositedToday: m.totalDepositedToday,
          pendingDropsAmount: m.pendingDropsAmount,
          pendingDropsCount: m.pendingDropsCount,
          netDrawerCash: isPrivileged ? m.netDrawerCash : 0,
          voucherCount: m.voucherCount,
          drawerStatus: m.drawerSession?.status ?? 'NOT_OPENED',
          drawer: safeDrawer,
          isRestrictedShiftView: !isPrivileged,
        },
        categoryBreakdownMonth: monthBreakdown,
      };
    });
  }

  // =========================================================================
  // DAILY CASH DRAWER OPENING FLOAT, TOP-UPS & BLIND SHIFT CLOSEOUT
  // =========================================================================
  @Get('drawer-movements')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getDrawerMovements(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const actorRoles = user.roles ?? [user.role];
      const isPrivileged = actorRoles.some((r) => ['owner', 'accountant', 'manager', 'night_auditor'].includes(r));
      try {
        const res = await c.query(
          `select id, drawer_date::text as "drawerDate", movement_type as "movementType",
                  amount::float8 as amount, source, reference, notes, status,
                  submitted_by_name as "submittedByName", approved_by_name as "approvedByName",
                  approved_at as "approvedAt", rejection_reason as "rejectionReason",
                  created_at as "createdAt"
           from cash_drawer_movements
           where tenant_id = $1 and property_id = $2
             ${!isPrivileged && actorRoles.includes('frontdesk') ? "and (drawer_date = current_date or status = 'PENDING_APPROVAL')" : ''}
           order by (case when status = 'PENDING_APPROVAL' then 0 else 1 end), created_at desc
           limit 60`,
          [user.tenantId, user.propertyId],
        );
        return res.rows;
      } catch (err: any) {
        if (err?.code === '42P01') return [];
        throw err;
      }
    });
  }

  @Get('drawer-audit')
  @Roles('owner', 'accountant', 'manager')
  @RequirePermission(PERMISSIONS.CASH_DEPOSIT_APPROVE)
  async getDrawerAuditHistory(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      try {
        const res = await c.query(
          `select id, drawer_date::text as "drawerDate", opening_float::float8 as "openingFloat",
                  closing_counted_cash::float8 as "closingCountedCash",
                  expected_closing_cash::float8 as "expectedClosingCash",
                  variance_amount::float8 as "varianceAmount",
                  status, opened_by_name as "openedByName", closed_by_name as "closedByName",
                  closing_notes as "closingNotes", opened_at as "openedAt", closed_at as "closedAt"
           from frontdesk_cash_drawers
           where tenant_id = $1 and property_id = $2
           order by drawer_date desc
           limit 14`,
          [user.tenantId, user.propertyId],
        );
        return res.rows;
      } catch (err: any) {
        if (err?.code === '42P01') return [];
        throw err;
      }
    });
  }

  @Post('drawer-open')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async openDailyDrawer(
    @CurrentUser() user: AuthUser,
    @Body() body: { openingFloat: number; source?: string; reference?: string; notes?: string },
  ) {
    const openingFloat = Math.round(Number(body?.openingFloat ?? 0) * 100) / 100;
    if (!Number.isFinite(openingFloat) || openingFloat < 0) {
      throw new BadRequestException('Opening float must be zero or a positive amount.');
    }
    const source =
      body?.source === 'BANK_WITHDRAWAL' || body?.source === 'OWNER_SAFE' ? body.source : 'CARRY_FORWARD';
    const isPrivileged = user.role === 'owner' || user.role === 'accountant' || user.role === 'manager';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = (
        await c.query(
          `select id, status, opening_float::float8 as "openingFloat"
           from frontdesk_cash_drawers
           where tenant_id = $1 and property_id = $2 and drawer_date = current_date
           for update`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];
      if (existing?.status === 'OPEN') {
        throw new BadRequestException("Today's cash drawer is already open. Use Float Top-Up to add more cash.");
      }

      const staffRow = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [user.id])).rows[0];
      const staffName = staffRow?.full_name || `Staff (${user.role})`;

      const prevClosed = (
        await c.query(
          `select drawer_date::text as "drawerDate" from frontdesk_cash_drawers
           where tenant_id = $1 and property_id = $2 and drawer_date < current_date
           order by drawer_date desc limit 1`,
          [user.tenantId, user.propertyId],
        )
      ).rows[0];

      // Immediate credit for CARRY_FORWARD (already in 1010) or privileged Manager/Accountant/Owner;
      // Front desk adding fresh Safe/Bank cash needs verification via cash_drawer_movements
      const immediateFloat = source === 'CARRY_FORWARD' || isPrivileged ? openingFloat : 0;

      const drawerRow = (
        await c.query(
          `insert into frontdesk_cash_drawers (
             tenant_id, property_id, drawer_date, opening_float, carried_from_date,
             opened_by, opened_by_name, status, closing_counted_cash, expected_closing_cash, variance_amount, closed_by, closed_by_name, closed_at
           ) values ($1, $2, current_date, $3, $4, $5, $6, 'OPEN', null, null, null, null, null, null)
           on conflict (property_id, drawer_date)
           do update set
             opening_float = case when frontdesk_cash_drawers.status = 'CLOSED' and $3 > 0 then $3 else frontdesk_cash_drawers.opening_float end,
             status = 'OPEN',
             closing_counted_cash = null,
             expected_closing_cash = null,
             variance_amount = null,
             closed_at = null
           returning id, drawer_date::text as "drawerDate", opening_float::float8 as "openingFloat",
                     status, opened_by_name as "openedByName", opened_at as "openedAt"`,
          [
            user.tenantId,
            user.propertyId,
            immediateFloat,
            source === 'CARRY_FORWARD' ? prevClosed?.drawerDate || null : null,
            user.id,
            staffName,
          ],
        )
      ).rows[0];

      let movement: any = null;
      if (openingFloat > 0) {
        const movStatus = source === 'CARRY_FORWARD' || isPrivileged ? 'APPROVED' : 'PENDING_APPROVAL';
        movement = (
          await c.query(
            `insert into cash_drawer_movements (
               tenant_id, property_id, drawer_date, movement_type, amount, source, reference, notes, status,
               submitted_by, submitted_by_name, approved_by, approved_by_name, approved_at
             ) values ($1, $2, current_date, 'OPENING_FLOAT', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             returning id, drawer_date::text as "drawerDate", movement_type as "movementType",
                       amount::float8 as amount, source, reference, notes, status,
                       submitted_by_name as "submittedByName", approved_by_name as "approvedByName", created_at as "createdAt"`,
            [
              user.tenantId,
              user.propertyId,
              openingFloat,
              source,
              body?.reference?.trim() || null,
              body?.notes?.trim() || null,
              movStatus,
              user.id,
              staffName,
              movStatus === 'APPROVED' ? user.id : null,
              movStatus === 'APPROVED' ? staffName : null,
              movStatus === 'APPROVED' ? new Date().toISOString() : null,
            ],
          )
        ).rows[0];

        if (movStatus === 'APPROVED' && source !== 'CARRY_FORWARD') {
          await postGlJournal(c, {
            tenantId: user.tenantId,
            propertyId: user.propertyId,
            voucherPrefix: 'FLT',
            sourceModule: 'CASH_FLOAT_TOPUP',
            sourceReferenceId: movement.id,
            narration: `Opening Cash Float Added (${source === 'BANK_WITHDRAWAL' ? 'Bank Withdrawal' : 'Owner Safe'}) by ${staffName}`,
            userId: user.id,
            lines: [
              { accountCode: '1010', debit: openingFloat, narration: 'Front Desk Drawer Opening Float' },
              {
                accountCode: source === 'BANK_WITHDRAWAL' ? '1020' : '3010',
                credit: openingFloat,
                narration: source === 'BANK_WITHDRAWAL' ? 'Bank Cash Withdrawal for Drawer Float' : 'Owner Safe Cash Float',
              },
            ],
          });
        }
      }

      return {
        success: true,
        drawer: drawerRow,
        movement,
        message:
          movement?.status === 'PENDING_APPROVAL'
            ? `Drawer opened. Fresh opening float of ₹${openingFloat.toLocaleString('en-IN')} queued for Manager / Accounts verification.`
            : `Cash drawer opened with ₹${openingFloat.toLocaleString('en-IN')} opening float.`,
      };
    });
  }

  @Post('drawer-topup')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async addDrawerFloat(
    @CurrentUser() user: AuthUser,
    @Body() body: { amount: number; source?: string; reference?: string; notes?: string },
  ) {
    const amount = Math.round(Number(body?.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Float top-up amount must be greater than zero.');
    }
    const source = body?.source === 'BANK_WITHDRAWAL' ? 'BANK_WITHDRAWAL' : 'OWNER_SAFE';
    const isPrivileged = user.role === 'owner' || user.role === 'accountant' || user.role === 'manager';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const staffRow = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [user.id])).rows[0];
      const staffName = staffRow?.full_name || `Staff (${user.role})`;

      // Ensure today's drawer session exists
      await c.query(
        `insert into frontdesk_cash_drawers (tenant_id, property_id, drawer_date, opening_float, opened_by, opened_by_name, status)
         values ($1, $2, current_date, 0, $3, $4, 'OPEN')
         on conflict (property_id, drawer_date) do nothing`,
        [user.tenantId, user.propertyId, user.id, staffName],
      );

      const status = isPrivileged ? 'APPROVED' : 'PENDING_APPROVAL';
      const movement = (
        await c.query(
          `insert into cash_drawer_movements (
             tenant_id, property_id, drawer_date, movement_type, amount, source, reference, notes, status,
             submitted_by, submitted_by_name, approved_by, approved_by_name, approved_at
           ) values ($1, $2, current_date, 'FLOAT_TOP_UP', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           returning id, drawer_date::text as "drawerDate", movement_type as "movementType",
                     amount::float8 as amount, source, reference, notes, status,
                     submitted_by_name as "submittedByName", approved_by_name as "approvedByName", created_at as "createdAt"`,
          [
            user.tenantId,
            user.propertyId,
            amount,
            source,
            body?.reference?.trim() || null,
            body?.notes?.trim() || null,
            status,
            user.id,
            staffName,
            isPrivileged ? user.id : null,
            isPrivileged ? staffName : null,
            isPrivileged ? new Date().toISOString() : null,
          ],
        )
      ).rows[0];

      if (isPrivileged) {
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'FLT',
          sourceModule: 'CASH_FLOAT_TOPUP',
          sourceReferenceId: movement.id,
          narration: `Drawer Change Float Added (${source === 'BANK_WITHDRAWAL' ? 'Bank Withdrawal' : 'Owner Safe'}) by ${staffName}`,
          userId: user.id,
          lines: [
            { accountCode: '1010', debit: amount, narration: 'Cash Drawer Change Float Top-Up' },
            {
              accountCode: source === 'BANK_WITHDRAWAL' ? '1020' : '3010',
              credit: amount,
              narration: source === 'BANK_WITHDRAWAL' ? 'Bank Cash Withdrawal' : 'Owner Safe Contribution',
            },
          ],
        });
      }

      return {
        success: true,
        movement,
        message: isPrivileged
          ? `Added ₹${amount.toLocaleString('en-IN')} change float to Cash Drawer (1010).`
          : `Float increase request of ₹${amount.toLocaleString('en-IN')} submitted for Manager / Accounts verification.`,
      };
    });
  }

  @Post('drawer-movements/:id/verify')
  @Roles('owner', 'accountant', 'manager')
  @RequirePermission(PERMISSIONS.CASH_DEPOSIT_APPROVE)
  async verifyDrawerMovement(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { action: 'approve' | 'reject'; reason?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const mov = (
        await c.query(
          `select id, drawer_date::text as "drawerDate", movement_type as "movementType",
                  amount::float8 as amount, source, status, submitted_by_name as "submittedByName"
           from cash_drawer_movements
           where id = $1 and property_id = $2 for update`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!mov) throw new NotFoundException('Drawer float record not found.');
      if (mov.status !== 'PENDING_APPROVAL') {
        throw new BadRequestException(`This float movement is already ${mov.status.toLowerCase()}.`);
      }

      const staffRow = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [user.id])).rows[0];
      const approverName = staffRow?.full_name || user.role;

      if (body?.action === 'reject') {
        const updated = (
          await c.query(
            `update cash_drawer_movements
             set status = 'REJECTED', approved_by = $2, approved_by_name = $3, approved_at = now(), rejection_reason = $4
             where id = $1
             returning id, status, approved_by_name as "approvedByName", rejection_reason as "rejectionReason"`,
            [id, user.id, approverName, body?.reason?.trim() || 'Float verification declined'],
          )
        ).rows[0];
        return { success: true, movement: updated, message: 'Float request rejected.' };
      }

      const updated = (
        await c.query(
          `update cash_drawer_movements
           set status = 'APPROVED', approved_by = $2, approved_by_name = $3, approved_at = now()
           where id = $1
           returning id, movement_type as "movementType", amount::float8 as amount, source, status, approved_by_name as "approvedByName", approved_at as "approvedAt"`,
          [id, user.id, approverName],
        )
      ).rows[0];

      if (mov.movementType === 'OPENING_FLOAT') {
        await c.query(
          `insert into frontdesk_cash_drawers (tenant_id, property_id, drawer_date, opening_float, opened_by, opened_by_name, status)
           values ($1, $2, $3::date, $4, $5, $6, 'OPEN')
           on conflict (property_id, drawer_date)
           do update set opening_float = frontdesk_cash_drawers.opening_float + $4`,
          [user.tenantId, user.propertyId, mov.drawerDate, Number(mov.amount), user.id, approverName],
        );
      }

      if (mov.source !== 'CARRY_FORWARD') {
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'FLT',
          sourceModule: 'CASH_FLOAT_TOPUP',
          sourceReferenceId: updated.id,
          narration: `Verified Drawer Float (${mov.submittedByName}) from ${mov.source === 'BANK_WITHDRAWAL' ? 'Bank' : 'Owner Safe'}`,
          userId: user.id,
          lines: [
            { accountCode: '1010', debit: Number(mov.amount), narration: 'Verified Cash Drawer Float Increase' },
            {
              accountCode: mov.source === 'BANK_WITHDRAWAL' ? '1020' : '3010',
              credit: Number(mov.amount),
              narration: mov.source === 'BANK_WITHDRAWAL' ? 'Bank Cash Withdrawal' : 'Owner Safe Contribution',
            },
          ],
        });
      }

      return {
        success: true,
        movement: updated,
        message: `Verified ₹${Number(mov.amount).toLocaleString('en-IN')} drawer float addition and updated General Ledger.`,
      };
    });
  }

  @Post('drawer-close')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async closeDailyDrawer(
    @CurrentUser() user: AuthUser,
    @Body() body: { countedCash: number; notes?: string },
  ) {
    const countedCash = Math.round(Number(body?.countedCash) * 100) / 100;
    if (!Number.isFinite(countedCash) || countedCash < 0) {
      throw new BadRequestException('Counted closing cash must be zero or positive.');
    }
    const isPrivileged = user.role === 'owner' || user.role === 'accountant' || user.role === 'manager';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const m = await this.computeTodayDrawerMetrics(c, user.tenantId, user.propertyId);
      const staffRow = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [user.id])).rows[0];
      const staffName = staffRow?.full_name || `Staff (${user.role})`;

      const expectedClosing = m.netDrawerCash;
      const variance = Math.round((countedCash - expectedClosing) * 100) / 100;

      const closed = (
        await c.query(
          `insert into frontdesk_cash_drawers (
             tenant_id, property_id, drawer_date, opening_float, opened_by, opened_by_name,
             status, closing_counted_cash, expected_closing_cash, variance_amount, closing_notes,
             closed_by, closed_by_name, closed_at
           ) values ($1, $2, current_date, $3, $4, $5, 'CLOSED', $6, $7, $8, $9, $4, $5, now())
           on conflict (property_id, drawer_date)
           do update set
             status = 'CLOSED',
             closing_counted_cash = $6,
             expected_closing_cash = $7,
             variance_amount = $8,
             closing_notes = $9,
             closed_by = $4,
             closed_by_name = $5,
             closed_at = now()
           returning id, drawer_date::text as "drawerDate", opening_float::float8 as "openingFloat",
                     status, closing_counted_cash::float8 as "closingCountedCash",
                     expected_closing_cash::float8 as "expectedClosingCash",
                     variance_amount::float8 as "varianceAmount",
                     closing_notes as "closingNotes", closed_by_name as "closedByName", closed_at as "closedAt"`,
          [
            user.tenantId,
            user.propertyId,
            m.openingFloat,
            user.id,
            staffName,
            countedCash,
            expectedClosing,
            variance,
            body?.notes?.trim() || null,
          ],
        )
      ).rows[0];

      return {
        success: true,
        drawer: isPrivileged
          ? closed
          : {
              id: closed.id,
              drawerDate: closed.drawerDate,
              openingFloat: closed.openingFloat,
              status: closed.status,
              closingCountedCash: closed.closingCountedCash,
              expectedClosingCash: null,
              varianceAmount: null,
              closingNotes: closed.closingNotes,
              closedByName: closed.closedByName,
              closedAt: closed.closedAt,
            },
        message: isPrivileged
          ? `Drawer closed. Counted ₹${countedCash.toLocaleString('en-IN')} vs Expected ₹${expectedClosing.toLocaleString('en-IN')} (Variance: ${variance >= 0 ? '+' : ''}₹${variance.toLocaleString('en-IN')}).`
          : `Blind shift cash count of ₹${countedCash.toLocaleString('en-IN')} recorded. Manager / Accounts will verify variance.`,
      };
    });
  }

  // =========================================================================
  // 2-STEP SHIFT CASH DROP / BANK REMITTANCE
  // =========================================================================
  @Get('cash-deposits')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getCashDeposits(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const actorRoles = user.roles ?? [user.role];
      const isPrivileged = actorRoles.some((r) => ['owner', 'accountant', 'manager', 'night_auditor'].includes(r));
      try {
        const res = await c.query(
          `select id, amount::float8 as amount, destination, reference, notes, status,
                  submitted_by_name as "submittedByName", approved_by_name as "approvedByName",
                  approved_at as "approvedAt", rejection_reason as "rejectionReason",
                  deposit_date::text as "depositDate", created_at as "createdAt"
           from cash_deposits
           where tenant_id = $1 and property_id = $2
             ${!isPrivileged && actorRoles.includes('frontdesk') ? "and (deposit_date = current_date or status = 'PENDING_APPROVAL')" : ''}
           order by (case when status = 'PENDING_APPROVAL' then 0 else 1 end), created_at desc
           limit 60`,
          [user.tenantId, user.propertyId],
        );
        return res.rows;
      } catch (err: any) {
        if (err?.code === '42P01') return [];
        throw err;
      }
    });
  }

  @Post('cash-deposits')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async createCashDeposit(
    @CurrentUser() user: AuthUser,
    @Body() body: { amount: number; destination?: string; reference?: string; notes?: string },
  ) {
    const amount = Math.round(Number(body?.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Cash drop amount must be greater than zero.');
    }
    const destination = body?.destination === 'OWNER_SAFE' ? 'OWNER_SAFE' : 'BANK_ACCOUNT';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const staffRow = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [user.id])).rows[0];
      const staffName = staffRow?.full_name || `Staff (${user.role})`;
      const autoVerify = user.role === 'owner' || user.role === 'accountant' || user.role === 'manager';
      const status = autoVerify ? 'DEPOSITED' : 'PENDING_APPROVAL';

      const row = (
        await c.query(
          `insert into cash_deposits (
             tenant_id, property_id, amount, destination, reference, notes, status,
             submitted_by, submitted_by_name, approved_by, approved_by_name, approved_at
           )
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           returning id, amount::float8 as amount, destination, reference, notes, status,
                     submitted_by_name as "submittedByName", approved_by_name as "approvedByName",
                     approved_at as "approvedAt", deposit_date::text as "depositDate", created_at as "createdAt"`,
          [
            user.tenantId,
            user.propertyId,
            amount,
            destination,
            body?.reference?.trim() || null,
            body?.notes?.trim() || null,
            status,
            user.id,
            staffName,
            autoVerify ? user.id : null,
            autoVerify ? staffName : null,
            autoVerify ? new Date().toISOString() : null,
          ],
        )
      ).rows[0];

      if (autoVerify) {
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'BNK',
          sourceModule: 'CASH_DEPOSIT',
          sourceReferenceId: row.id,
          narration: `Cash Deposit (${destination === 'OWNER_SAFE' ? 'Owner Safe' : 'Bank Account'}) by ${staffName}`,
          userId: user.id,
          lines: [
            {
              accountCode: destination === 'OWNER_SAFE' ? '3010' : '1020',
              debit: amount,
              narration: destination === 'OWNER_SAFE' ? 'Owner Cash Withdrawal / Safe' : 'Bank Cash Deposit',
            },
            { accountCode: '1010', credit: amount, narration: 'Front Desk Cash Drawer Remittance' },
          ],
        });
      }

      return {
        success: true,
        deposit: row,
        message: autoVerify
          ? `₹${amount.toLocaleString('en-IN')} verified and posted to ${destination === 'OWNER_SAFE' ? 'Owner Safe' : 'Bank Ledger'}.`
          : `Shift Cash Drop of ₹${amount.toLocaleString('en-IN')} submitted for Manager / Accounts verification.`,
      };
    });
  }

  @Post('cash-deposits/:id/verify')
  @Roles('owner', 'accountant', 'manager')
  @RequirePermission(PERMISSIONS.CASH_DEPOSIT_APPROVE)
  async verifyCashDeposit(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { action: 'approve' | 'reject'; reason?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const drop = (
        await c.query(
          `select id, amount::float8 as amount, destination, status, submitted_by_name as "submittedByName"
           from cash_deposits where id = $1 and property_id = $2 for update`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!drop) throw new NotFoundException('Cash drop record not found.');
      if (drop.status !== 'PENDING_APPROVAL') {
        throw new BadRequestException(`This cash drop is already ${drop.status.toLowerCase()}.`);
      }

      const staffRow = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [user.id])).rows[0];
      const approverName = staffRow?.full_name || user.role;

      if (body?.action === 'reject') {
        const updated = (
          await c.query(
            `update cash_deposits
             set status = 'REJECTED', approved_by = $2, approved_by_name = $3, approved_at = now(), rejection_reason = $4
             where id = $1
             returning id, status, approved_by_name as "approvedByName", rejection_reason as "rejectionReason"`,
            [id, user.id, approverName, body?.reason?.trim() || 'Amount mismatch at verification'],
          )
        ).rows[0];
        return { success: true, deposit: updated, message: 'Cash drop rejected.' };
      }

      const updated = (
        await c.query(
          `update cash_deposits
           set status = 'DEPOSITED', approved_by = $2, approved_by_name = $3, approved_at = now()
           where id = $1
           returning id, amount::float8 as amount, destination, status, approved_by_name as "approvedByName", approved_at as "approvedAt"`,
          [id, user.id, approverName],
        )
      ).rows[0];

      await postGlJournal(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        voucherPrefix: 'BNK',
        sourceModule: 'CASH_DEPOSIT',
        sourceReferenceId: updated.id,
        narration: `Verified Shift Cash Drop (${drop.submittedByName}) → ${drop.destination === 'OWNER_SAFE' ? 'Owner Safe' : 'Bank Account'}`,
        userId: user.id,
        lines: [
          {
            accountCode: drop.destination === 'OWNER_SAFE' ? '3010' : '1020',
            debit: Number(drop.amount),
            narration: drop.destination === 'OWNER_SAFE' ? 'Owner Safe Remittance' : 'Verified Bank Deposit',
          },
          { accountCode: '1010', credit: Number(drop.amount), narration: 'Front Desk Cash Drawer Verified Drop' },
        ],
      });

      return {
        success: true,
        deposit: updated,
        message: `Verified ₹${Number(drop.amount).toLocaleString('en-IN')} cash deposit and updated General Ledger.`,
      };
    });
  }

  // =========================================================================
  // EXPENSE CATEGORIES (CRUD + TRANSFER BEFORE DELETE)
  // =========================================================================
  private async ensureDefaultExpenseCategories(c: any, tenantId: string, propertyId: string) {
    const cnt = await c.query(`select count(id)::int as count from expense_categories where property_id = $1`, [
      propertyId,
    ]);
    if (Number(cnt.rows[0]?.count ?? 0) > 0) return;
    await c.query(
      `insert into expense_categories (tenant_id, property_id, code, name, icon, badge_color, gl_account_code, description, is_system)
       values
         ($1, $2, 'DIESEL_GENSET', 'GenSet Diesel & Fuel', '⛽', 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300', '5020', 'Diesel for power backup generator sets and maintenance oils.', false),
         ($1, $2, 'KITCHEN_PERISHABLES', 'Milk, Bread & Perishables', '🥛', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300', '5010', 'Fresh cow milk, artisan breads, eggs, dairy and daily vegetables.', false),
         ($1, $2, 'GUEST_LAUNDRY', 'Outsourced Guest Laundry', '🧺', 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300', '5050', 'Dry cleaning and urgent pressing outsourced to local partner laundries.', false),
         ($1, $2, 'PROPERTY_REPAIRS', 'Plumbing & Electrical Spares', '🔧', 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300', '5030', 'Emergency pipe washers, taps, MCB switches, fuses and AC capacitors.', false),
         ($1, $2, 'STAFF_WELFARE', 'Staff Tea & Welfare', '☕', 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300', '5040', 'Duty staff evening tea, biscuits, pantry welfare and shift rations.', false),
         ($1, $2, 'FRONT_DESK_SUPPLIES', 'Stationery & Key Sleeves', '📝', 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300', '5060', 'Thermal receipt rolls, RFID keycard jackets, registration pads.', false),
         ($1, $2, 'MUNICIPAL_UTILITIES', 'Water Tanker & Municipal', '💧', 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300', '5020', 'Commercial emergency water tankers, garbage cess and municipality refills.', false),
         ($1, $2, 'OTHER', 'General Petty Cash Sundry', '📦', 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300', '5030', 'Unclassified emergency petty cash disbursements.', false)
       on conflict (property_id, code) do nothing`,
      [tenantId, propertyId],
    );
  }

  @Get('categories')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getCategories(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await this.ensureDefaultExpenseCategories(c, user.tenantId, user.propertyId);
      const res = await c.query(
        `select ec.id, ec.code, ec.name, ec.icon, ec.badge_color as "badgeColor",
                coalesce(ec.gl_account_code, '5030') as "glAccountCode",
                ec.description, ec.is_system as "isSystem", ec.created_at as "createdAt",
                (select count(*)::int from hotel_expenses he where he.property_id = ec.property_id and he.category = ec.code) as "vouchersCount",
                (select count(*)::int from common_expense_items ci where ci.property_id = ec.property_id and ci.category_code = ec.code and ci.is_active = true) as "templatesCount"
         from expense_categories ec
         where ec.property_id = $1
         order by ec.is_system desc, ec.name asc`,
        [user.propertyId],
      );
      return res.rows;
    });
  }

  @Post('categories')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async createCategory(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      code?: string;
      icon?: string;
      badgeColor?: string;
      glAccountCode?: string;
      description?: string;
    },
  ) {
    if (!body?.name?.trim()) throw new BadRequestException('Category name is required.');
    const code = (body.code || body.name.toUpperCase().replace(/[^A-Z0-9]/g, '_')).trim();
    const glAccountCode = body.glAccountCode?.trim() || DEFAULT_EXPENSE_GL_BY_CODE[code] || '5030';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into expense_categories (
           tenant_id, property_id, code, name, icon, badge_color, gl_account_code, description, is_system
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, false)
         on conflict (property_id, code)
         do update set name = excluded.name, icon = excluded.icon, gl_account_code = excluded.gl_account_code, description = excluded.description
         returning id, code, name, icon, badge_color as "badgeColor",
                   gl_account_code as "glAccountCode", description, is_system as "isSystem"`,
        [
          user.tenantId,
          user.propertyId,
          code,
          body.name.trim(),
          body.icon || '📦',
          body.badgeColor || 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
          glAccountCode,
          body.description?.trim() || null,
        ],
      );
      return { success: true, category: res.rows[0], message: `Category "${body.name}" saved.` };
    });
  }

  @Patch('categories/:id')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async updateCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { name?: string; icon?: string; description?: string; glAccountCode?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body.name?.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body.icon !== undefined) {
        params.push(body.icon?.trim() || '📦');
        updates.push(`icon = $${params.length}`);
      }
      if (body.description !== undefined) {
        params.push(body.description?.trim() || null);
        updates.push(`description = $${params.length}`);
      }
      if (body.glAccountCode?.trim()) {
        params.push(body.glAccountCode.trim());
        updates.push(`gl_account_code = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('No category fields provided to update.');

      const res = await c.query(
        `update expense_categories set ${updates.join(', ')}
         where id = $1 and property_id = $2
         returning id, code, name, icon, badge_color as "badgeColor",
                   coalesce(gl_account_code, '5030') as "glAccountCode", description, is_system as "isSystem"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Expense category not found.');
      return { success: true, category: res.rows[0], message: `Category "${res.rows[0].name}" updated.` };
    });
  }

  @Delete('categories/:id')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async deleteCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('targetCategoryCode') targetQuery?: string,
    @Body() body?: { targetCategoryCode?: string },
  ) {
    const targetCategoryCode = (body?.targetCategoryCode || targetQuery || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cat = (
        await c.query(
          `select id, code, name from expense_categories where id = $1 and property_id = $2 for update`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!cat) throw new NotFoundException('Expense category not found.');

      const totalCats = (
        await c.query(`select count(id)::int as count from expense_categories where property_id = $1`, [user.propertyId])
      ).rows[0];
      if (Number(totalCats?.count ?? 0) <= 1) {
        throw new BadRequestException('Cannot delete the only remaining expense category.');
      }

      const usage = (
        await c.query(
          `select
             (select count(id)::int from hotel_expenses where property_id = $1 and category = $2) as vouchers,
             (select count(id)::int from common_expense_items where property_id = $1 and category_code = $2 and is_active = true) as templates`,
          [user.propertyId, cat.code],
        )
      ).rows[0];
      const itemCount = Number(usage?.vouchers ?? 0) + Number(usage?.templates ?? 0);

      let movedCount = 0;
      if (itemCount > 0) {
        if (!targetCategoryCode || targetCategoryCode === cat.code) {
          throw new BadRequestException(
            `This category has ${usage.vouchers} expense voucher(s) and ${usage.templates} recurring template(s). Select another category to transfer them before deleting.`,
          );
        }
        const targetCat = (
          await c.query(
            `select code, name from expense_categories where property_id = $1 and code = $2`,
            [user.propertyId, targetCategoryCode],
          )
        ).rows[0];
        if (!targetCat) {
          throw new BadRequestException('Target replacement category not found.');
        }

        const r1 = await c.query(
          `update hotel_expenses set category = $3 where property_id = $1 and category = $2`,
          [user.propertyId, cat.code, targetCat.code],
        );
        const r2 = await c.query(
          `update common_expense_items set category_code = $3 where property_id = $1 and category_code = $2`,
          [user.propertyId, cat.code, targetCat.code],
        );
        movedCount = (r1.rowCount || 0) + (r2.rowCount || 0);
      }

      await c.query(`delete from expense_categories where id = $1 and property_id = $2`, [id, user.propertyId]);
      return {
        success: true,
        transferredCount: movedCount,
        message:
          movedCount > 0
            ? `Category "${cat.name}" deleted and ${movedCount} item(s) transferred.`
            : `Category "${cat.name}" deleted.`,
      };
    });
  }

  // =========================================================================
  // APPROVED HOTEL VENDORS (CRUD)
  // =========================================================================
  @Get('vendors')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getVendors(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select id, name, category, contact_person as "contactPerson",
                phone, email, gstin, pan_number as "panNumber", address,
                payment_terms as "paymentTerms", is_active as "isActive",
                created_at as "createdAt"
         from hotel_vendors
         where property_id = $1
         order by is_active desc, name asc`,
        [user.propertyId],
      );
      return res.rows;
    });
  }

  @Post('vendors')
  @Roles('owner', 'manager', 'accountant', 'storekeeper')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async createVendor(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      category?: string;
      contactPerson?: string;
      phone?: string;
      email?: string;
      gstin?: string;
      panNumber?: string;
      address?: string;
      paymentTerms?: string;
    },
  ) {
    if (!body?.name?.trim()) throw new BadRequestException('Vendor legal or trade name is required.');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into hotel_vendors (
           tenant_id, property_id, name, category, contact_person, phone,
           email, gstin, pan_number, address, payment_terms
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (property_id, name)
         do update set
           category = excluded.category,
           contact_person = excluded.contact_person,
           phone = excluded.phone,
           email = excluded.email,
           gstin = excluded.gstin,
           pan_number = excluded.pan_number,
           address = excluded.address,
           payment_terms = excluded.payment_terms,
           is_active = true
         returning id, name, category, contact_person as "contactPerson",
                   phone, email, gstin, pan_number as "panNumber", address,
                   payment_terms as "paymentTerms", is_active as "isActive"`,
        [
          user.tenantId,
          user.propertyId,
          body.name.trim(),
          body.category?.trim() || 'General Supplier',
          body.contactPerson?.trim() || null,
          body.phone?.trim() || null,
          body.email?.trim() || null,
          body.gstin?.trim()?.toUpperCase() || null,
          body.panNumber?.trim()?.toUpperCase() || null,
          body.address?.trim() || null,
          body.paymentTerms?.trim() || 'Cash on Delivery',
        ],
      );
      return { success: true, vendor: res.rows[0], message: `Vendor "${body.name}" registered.` };
    });
  }

  @Patch('vendors/:id')
  @Roles('owner', 'manager', 'accountant', 'storekeeper')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async updateVendor(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      category?: string;
      contactPerson?: string;
      phone?: string;
      email?: string;
      gstin?: string;
      panNumber?: string;
      address?: string;
      paymentTerms?: string;
      isActive?: boolean;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];

      if (body.name) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body.category) {
        params.push(body.category.trim());
        updates.push(`category = $${params.length}`);
      }
      if (body.contactPerson !== undefined) {
        params.push(body.contactPerson?.trim() || null);
        updates.push(`contact_person = $${params.length}`);
      }
      if (body.phone !== undefined) {
        params.push(body.phone?.trim() || null);
        updates.push(`phone = $${params.length}`);
      }
      if (body.email !== undefined) {
        params.push(body.email?.trim() || null);
        updates.push(`email = $${params.length}`);
      }
      if (body.gstin !== undefined) {
        params.push(body.gstin?.trim()?.toUpperCase() || null);
        updates.push(`gstin = $${params.length}`);
      }
      if (body.paymentTerms) {
        params.push(body.paymentTerms.trim());
        updates.push(`payment_terms = $${params.length}`);
      }
      if (body.isActive !== undefined) {
        params.push(body.isActive);
        updates.push(`is_active = $${params.length}`);
      }

      if (!updates.length) throw new BadRequestException('No fields to update.');

      const res = await c.query(
        `update hotel_vendors set ${updates.join(', ')} where id = $1 and property_id = $2 returning id, name, is_active as "isActive"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Vendor not found.');
      return { success: true, vendor: res.rows[0] };
    });
  }

  @Delete('vendors/:id')
  @Roles('owner', 'manager', 'accountant', 'storekeeper')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async deleteVendor(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `update hotel_vendors set is_active = false where id = $1 and property_id = $2 returning name`,
        [id, user.propertyId],
      );
      if (!res.rowCount) throw new NotFoundException('Vendor not found.');
      return { success: true, message: `Vendor "${res.rows[0].name}" deactivated.` };
    });
  }

  // =========================================================================
  // COMMON EXPENSE ITEMS / STANDARD RECURRING EXPENSES (CRUD)
  // =========================================================================
  @Get('common-items')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getCommonExpenseItems(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select id, name, category_code as "categoryCode",
                default_amount::float8 as "defaultAmount",
                default_vendor_name as "defaultVendorName",
                default_payment_mode as "defaultPaymentMode",
                description, is_active as "isActive", created_at as "createdAt"
         from common_expense_items
         where property_id = $1 and is_active = true
         order by name asc`,
        [user.propertyId],
      );
      return res.rows;
    });
  }

  @Post('common-items')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async createCommonExpenseItem(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      categoryCode: string;
      defaultAmount?: number;
      defaultVendorName?: string;
      defaultPaymentMode?: string;
      description?: string;
    },
  ) {
    if (!body?.name?.trim()) throw new BadRequestException('Expense item name is required.');
    if (!body?.categoryCode?.trim()) throw new BadRequestException('Category code is required.');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into common_expense_items (
           tenant_id, property_id, name, category_code, default_amount,
           default_vendor_name, default_payment_mode, description, is_active
         ) values ($1, $2, $3, $4, coalesce($5, 0), $6, coalesce($7, 'CASH_DRAWER'), $8, true)
         on conflict (property_id, name)
         do update set
           category_code = excluded.category_code,
           default_amount = excluded.default_amount,
           default_vendor_name = excluded.default_vendor_name,
           default_payment_mode = excluded.default_payment_mode,
           description = excluded.description,
           is_active = true
         returning id, name, category_code as "categoryCode",
                   default_amount::float8 as "defaultAmount",
                   default_vendor_name as "defaultVendorName",
                   default_payment_mode as "defaultPaymentMode",
                   description, is_active as "isActive"`,
        [
          user.tenantId,
          user.propertyId,
          body.name.trim(),
          body.categoryCode.trim(),
          body.defaultAmount ?? 0,
          body.defaultVendorName?.trim() || null,
          body.defaultPaymentMode?.trim() || 'CASH_DRAWER',
          body.description?.trim() || null,
        ],
      );
      return {
        success: true,
        item: res.rows[0],
        message: `Common expense item "${res.rows[0].name}" registered.`,
      };
    });
  }

  @Patch('common-items/:id')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async updateCommonExpenseItem(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      categoryCode?: string;
      defaultAmount?: number;
      defaultVendorName?: string;
      defaultPaymentMode?: string;
      description?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body?.name !== undefined && body.name.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body?.categoryCode !== undefined && body.categoryCode.trim()) {
        params.push(body.categoryCode.trim());
        updates.push(`category_code = $${params.length}`);
      }
      if (body?.defaultAmount !== undefined && Number.isFinite(Number(body.defaultAmount))) {
        params.push(Math.max(0, Number(body.defaultAmount)));
        updates.push(`default_amount = $${params.length}`);
      }
      if (body?.defaultVendorName !== undefined) {
        params.push(body.defaultVendorName.trim() || null);
        updates.push(`default_vendor_name = $${params.length}`);
      }
      if (body?.defaultPaymentMode !== undefined && body.defaultPaymentMode.trim()) {
        params.push(body.defaultPaymentMode.trim());
        updates.push(`default_payment_mode = $${params.length}`);
      }
      if (body?.description !== undefined) {
        params.push(body.description.trim() || null);
        updates.push(`description = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('Provide at least one field to update.');

      const res = await c.query(
        `update common_expense_items
         set ${updates.join(', ')}
         where id = $1 and property_id = $2 and is_active = true
         returning id, name, category_code as "categoryCode",
                   default_amount::float8 as "defaultAmount",
                   default_vendor_name as "defaultVendorName",
                   default_payment_mode as "defaultPaymentMode",
                   description, is_active as "isActive"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Common expense template not found.');
      return {
        success: true,
        item: res.rows[0],
        message: `Common expense "${res.rows[0].name}" updated.`,
      };
    });
  }

  @Delete('common-items/:id')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async deleteCommonExpenseItem(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `update common_expense_items set is_active = false where id = $1 and property_id = $2 returning name`,
        [id, user.propertyId],
      );
      if (!res.rowCount) throw new NotFoundException('Expense item not found.');
      return { success: true, message: `Common expense "${res.rows[0].name}" removed.` };
    });
  }

  // =========================================================================
  // DIGITAL CONCIERGE SETTINGS
  // =========================================================================
  @Get('concierge-settings')
  @RequirePermission(PERMISSIONS.EXPENSES_VIEW)
  async getConciergeSettings(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select wifi_ssid as "wifiSsid", wifi_password as "wifiPassword",
                reception_phone as "receptionPhone", reception_whatsapp as "receptionWhatsapp",
                breakfast_timing as "breakfastTiming", pool_timing as "poolTiming",
                gym_timing as "gymTiming", google_review_url as "googleReviewUrl"
         from concierge_settings
         where property_id = $1`,
        [user.propertyId],
      );
      if (!res.rowCount) {
        const prop = (await c.query(`select name, contact_phone from properties where id = $1`, [user.propertyId])).rows[0];
        const safePrefix = String(prop?.name || 'Hotel').replace(/[^A-Za-z0-9]/g, '').slice(0, 14) || 'Hotel';
        return {
          wifiSsid: `${safePrefix}_Guest_5G`,
          wifiPassword: 'WelcomeGuest',
          receptionPhone: prop?.contact_phone || '+91 98000 00000',
          receptionWhatsapp: prop?.contact_phone || '+91 98000 00000',
          breakfastTiming: '7:30 AM - 10:30 AM (Main Dining)',
          poolTiming: '6:00 AM - 8:00 PM',
          gymTiming: '24 Hours (Keycard Access)',
          googleReviewUrl: '',
        };
      }
      return res.rows[0];
    });
  }

  @Post('concierge-settings')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async updateConciergeSettings(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      wifiSsid: string;
      wifiPassword: string;
      receptionPhone: string;
      receptionWhatsapp: string;
      breakfastTiming?: string;
      poolTiming?: string;
      gymTiming?: string;
      googleReviewUrl?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into concierge_settings (
           tenant_id, property_id, wifi_ssid, wifi_password, reception_phone,
           reception_whatsapp, breakfast_timing, pool_timing, gym_timing, google_review_url, updated_at
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
         on conflict (property_id)
         do update set
           wifi_ssid = excluded.wifi_ssid,
           wifi_password = excluded.wifi_password,
           reception_phone = excluded.reception_phone,
           reception_whatsapp = excluded.reception_whatsapp,
           breakfast_timing = excluded.breakfast_timing,
           pool_timing = excluded.pool_timing,
           gym_timing = excluded.gym_timing,
           google_review_url = excluded.google_review_url,
           updated_at = now()
         returning wifi_ssid as "wifiSsid", wifi_password as "wifiPassword",
                   reception_phone as "receptionPhone", reception_whatsapp as "receptionWhatsapp",
                   breakfast_timing as "breakfastTiming", pool_timing as "poolTiming",
                   gym_timing as "gymTiming", google_review_url as "googleReviewUrl"`,
        [
          user.tenantId,
          user.propertyId,
          body.wifiSsid || 'Hotel_Guest_5G',
          body.wifiPassword || 'WelcomeGuest',
          body.receptionPhone || '',
          body.receptionWhatsapp || '',
          body.breakfastTiming || '7:30 AM - 10:30 AM',
          body.poolTiming || '6:00 AM - 8:00 PM',
          body.gymTiming || '24 Hours',
          body.googleReviewUrl || '',
        ],
      );
      return { success: true, settings: res.rows[0], message: 'In-Room Digital Concierge configuration saved.' };
    });
  }

  // =========================================================================
  // EXPENSE VOUCHERS
  // =========================================================================
  @Post()
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async createExpense(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      category: string;
      amount: number;
      paymentMode?: string;
      paidTo: string;
      invoiceRef?: string;
      notes?: string;
      receiptUrl?: string;
      expenseDate?: string;
    },
  ) {
    if (!body?.category) throw new BadRequestException('Expense category is required.');
    const amount = Number(body?.amount);
    if (!amount || amount <= 0) throw new BadRequestException('Expense amount must be greater than zero.');
    if (!body?.paidTo?.trim()) throw new BadRequestException('Paid To / Vendor name is required.');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // Auto-generate voucher number: EXP-YYYYMM-XXXX
      const countRes = await c.query(
        `select count(id) from hotel_expenses where property_id = $1 and expense_date = coalesce($2::date, current_date)`,
        [user.propertyId, body.expenseDate || null],
      );
      const seq = Number(countRes.rows[0]?.count || 0) + 1;
      const dateStr = (body.expenseDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '').slice(0, 6);
      const voucherNumber = `EXP-${dateStr}-${String(seq).padStart(3, '0')}`;

      const res = await c.query(
        `insert into hotel_expenses (
           tenant_id, property_id, voucher_number, category, amount,
           payment_mode, paid_to, invoice_ref, receipt_url, notes,
           logged_by, expense_date
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, coalesce($12::date, current_date))
         returning id, voucher_number as "voucherNumber", category, amount::float8 as amount,
                   payment_mode as "paymentMode", paid_to as "paidTo", invoice_ref as "invoiceRef",
                   receipt_url as "receiptUrl", notes, logged_by as "loggedBy",
                   expense_date as "expenseDate", created_at as "createdAt"`,
        [
          user.tenantId,
          user.propertyId,
          voucherNumber,
          body.category,
          amount,
          body.paymentMode || 'CASH_DRAWER',
          body.paidTo.trim(),
          body.invoiceRef?.trim() || null,
          body.receiptUrl || null,
          body.notes?.trim() || null,
          `Staff (${user.role})`,
          body.expenseDate || null,
        ],
      );

      const voucher = res.rows[0];
      const catGlRow = (
        await c.query(
          `select gl_account_code from expense_categories where property_id = $1 and code = $2 limit 1`,
          [user.propertyId, body.category],
        )
      ).rows[0];
      const expenseGlCode = catGlRow?.gl_account_code || DEFAULT_EXPENSE_GL_BY_CODE[body.category] || '5030';
      const isCashDrawer = (body.paymentMode || 'CASH_DRAWER') === 'CASH_DRAWER';
      await postGlJournal(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        voucherPrefix: 'EXP',
        voucherDate: voucher.expenseDate ? String(voucher.expenseDate).slice(0, 10) : undefined,
        sourceModule: 'PETTY_CASH',
        sourceReferenceId: voucher.id,
        narration: `Petty Cash Expense: ${body.category} to ${body.paidTo.trim()} (${voucherNumber})`,
        userId: user.id,
        lines: [
          { accountCode: expenseGlCode, debit: amount, narration: `${body.category}: ${body.paidTo.trim()}` },
          { accountCode: isCashDrawer ? '1010' : '1020', credit: amount, narration: isCashDrawer ? 'Cash Drawer Payout' : 'Bank/UPI Expense Payout' },
        ],
      });

      return {
        success: true,
        voucher,
        message: `Expense voucher ${voucherNumber} logged successfully.`,
      };
    });
  }

  @Patch(':id')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async updateExpense(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      category?: string;
      amount?: number;
      paymentMode?: string;
      paidTo?: string;
      invoiceRef?: string;
      notes?: string;
      expenseDate?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const oldRow = (
        await c.query(
          `select id, voucher_number as "voucherNumber", category, amount::float8 as amount,
                  payment_mode as "paymentMode", paid_to as "paidTo", invoice_ref as "invoiceRef",
                  notes, expense_date::text as "expenseDate"
           from hotel_expenses where id = $1 and property_id = $2 for update`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!oldRow) throw new NotFoundException('Expense voucher not found.');

      const nextCategory = body.category?.trim() || oldRow.category;
      const nextAmount = body.amount !== undefined ? Number(body.amount) : Number(oldRow.amount);
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
        throw new BadRequestException('Expense amount must be greater than zero.');
      }
      const nextMode = body.paymentMode?.trim() || oldRow.paymentMode || 'CASH_DRAWER';
      const nextPaidTo = body.paidTo !== undefined ? body.paidTo.trim() : oldRow.paidTo;
      if (!nextPaidTo) throw new BadRequestException('Paid To / Vendor name is required.');
      const nextInvoiceRef = body.invoiceRef !== undefined ? (body.invoiceRef.trim() || null) : oldRow.invoiceRef;
      const nextNotes = body.notes !== undefined ? (body.notes.trim() || null) : oldRow.notes;
      const nextDate = body.expenseDate ? body.expenseDate.slice(0, 10) : String(oldRow.expenseDate).slice(0, 10);

      const res = await c.query(
        `update hotel_expenses
         set category = $3,
             amount = $4,
             payment_mode = $5,
             paid_to = $6,
             invoice_ref = $7,
             notes = $8,
             expense_date = $9::date
         where id = $1 and property_id = $2
         returning id, voucher_number as "voucherNumber", category, amount::float8 as amount,
                   payment_mode as "paymentMode", paid_to as "paidTo", invoice_ref as "invoiceRef",
                   receipt_url as "receiptUrl", notes, logged_by as "loggedBy",
                   expense_date as "expenseDate", created_at as "createdAt"`,
        [id, user.propertyId, nextCategory, nextAmount, nextMode, nextPaidTo, nextInvoiceRef, nextNotes, nextDate],
      );
      const updated = res.rows[0];

      const financialChanged =
        Number(oldRow.amount) !== nextAmount ||
        oldRow.category !== nextCategory ||
        oldRow.paymentMode !== nextMode ||
        String(oldRow.expenseDate).slice(0, 10) !== nextDate;

      if (financialChanged) {
        const oldCatGl = (
          await c.query(
            `select gl_account_code from expense_categories where property_id = $1 and code = $2 limit 1`,
            [user.propertyId, oldRow.category],
          )
        ).rows[0]?.gl_account_code;
        const oldGlCode = oldCatGl || DEFAULT_EXPENSE_GL_BY_CODE[oldRow.category] || '5030';
        const wasCashDrawer = (oldRow.paymentMode || 'CASH_DRAWER') === 'CASH_DRAWER';

        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'REV',
          voucherDate: String(oldRow.expenseDate).slice(0, 10),
          sourceModule: 'PETTY_CASH_REVERSAL',
          sourceReferenceId: oldRow.id,
          narration: `Voucher Revision Reversal: ${oldRow.voucherNumber} (${oldRow.paidTo})`,
          userId: user.id,
          lines: [
            { accountCode: wasCashDrawer ? '1010' : '1020', debit: Number(oldRow.amount), narration: `Revision Reversal (${oldRow.voucherNumber})` },
            { accountCode: oldGlCode, credit: Number(oldRow.amount), narration: `Expense Revision (${oldRow.category})` },
          ],
        });

        const newCatGl = (
          await c.query(
            `select gl_account_code from expense_categories where property_id = $1 and code = $2 limit 1`,
            [user.propertyId, nextCategory],
          )
        ).rows[0]?.gl_account_code;
        const newGlCode = newCatGl || DEFAULT_EXPENSE_GL_BY_CODE[nextCategory] || '5030';
        const isCashDrawer = nextMode === 'CASH_DRAWER';

        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'EXP',
          voucherDate: nextDate,
          sourceModule: 'PETTY_CASH',
          sourceReferenceId: updated.id,
          narration: `Revised Petty Cash Expense: ${nextCategory} to ${nextPaidTo} (${updated.voucherNumber})`,
          userId: user.id,
          lines: [
            { accountCode: newGlCode, debit: nextAmount, narration: `${nextCategory}: ${nextPaidTo}` },
            { accountCode: isCashDrawer ? '1010' : '1020', credit: nextAmount, narration: isCashDrawer ? 'Cash Drawer Payout' : 'Bank/UPI Expense Payout' },
          ],
        });
      }

      return {
        success: true,
        voucher: updated,
        message: `Voucher ${updated.voucherNumber} updated successfully.`,
      };
    });
  }

  @Delete(':id')
  @Roles('owner', 'manager', 'accountant')
  @RequirePermission(PERMISSIONS.EXPENSES_MANAGE)
  async deleteExpense(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `delete from hotel_expenses where id = $1 and property_id = $2
         returning id, voucher_number as "voucherNumber", category, amount::float8 as amount,
                   payment_mode as "paymentMode", paid_to as "paidTo"`,
        [id, user.propertyId],
      );
      if (!res.rowCount) throw new NotFoundException('Expense voucher not found.');
      const deleted = res.rows[0];

      const catGlRow = (
        await c.query(
          `select gl_account_code from expense_categories where property_id = $1 and code = $2 limit 1`,
          [user.propertyId, deleted.category],
        )
      ).rows[0];
      const expenseGlCode = catGlRow?.gl_account_code || DEFAULT_EXPENSE_GL_BY_CODE[deleted.category] || '5030';
      const isCashDrawer = (deleted.paymentMode || 'CASH_DRAWER') === 'CASH_DRAWER';

      await postGlJournal(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        voucherPrefix: 'REV',
        sourceModule: 'PETTY_CASH_REVERSAL',
        sourceReferenceId: deleted.id,
        narration: `Cancelled Expense Voucher Reversal: ${deleted.voucherNumber} (${deleted.paidTo})`,
        userId: user.id,
        lines: [
          { accountCode: isCashDrawer ? '1010' : '1020', debit: Number(deleted.amount), narration: `Cash/Bank Reversal (${deleted.voucherNumber})` },
          { accountCode: expenseGlCode, credit: Number(deleted.amount), narration: `Expense Reversal (${deleted.category})` },
        ],
      });

      return { success: true, message: `Voucher ${deleted.voucherNumber} cancelled and reversed from GL.` };
    });
  }
}
