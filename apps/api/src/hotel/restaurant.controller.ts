import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  FEATURES,
  PERMISSIONS,
  convertToStorageUnit,
  createKotOrderSchema,
  updateKotStatusSchema,
  chargeKotToRoomSchema,
  punchKotRoundSchema,
  mergeTablesSchema,
  transferTableSchema,
  adjustKotBillSchema,
  splitKotBillSchema,
  settleKotSplitSchema,
  createRestaurantTableSchema,
  updateRestaurantTableSchema,
  createMenuCategorySchema,
  createMenuItemSchema,
  createRestaurantOutletSchema,
  updateAggregatorOrderStatusSchema,
  toggleMenuItemStockSchema,
  closeShiftSchema,
  simulateAggregatorOrderSchema,
  updateOutletAggregatorConfigSchema,
  type CreateKotOrderInput,
  type UpdateKotStatusInput,
  type ChargeKotToRoomInput,
  type PunchKotRoundInput,
  type MergeTablesInput,
  type TransferTableInput,
  type AdjustKotBillInput,
  type SplitKotBillInput,
  type SettleKotSplitInput,
  type CreateRestaurantTableInput,
  type UpdateRestaurantTableInput,
  type CreateMenuCategoryInput,
  type CreateMenuItemInput,
  type CreateRestaurantOutletInput,
  type UpdateAggregatorOrderStatusInput,
  type ToggleMenuItemStockInput,
  type CloseShiftInput,
  type SimulateAggregatorOrderInput,
  type UpdateOutletAggregatorConfigInput,
} from '@erp/shared';
import { AuthUser, CurrentUser } from '../common/current-user';
import { RequirePermission } from '../common/permission-guard';
import { RequireFeature } from '../entitlements/require-feature';
import { DbService } from '../db/db.service';
import { postGlJournal, recomputeFolioAndGroupStatus } from './folio-sync';
import { InventoryBomService } from './inventory-bom.service';

@Controller('hotel/restaurant')
@RequireFeature(FEATURES.HOTEL_RESTAURANT_POS)
export class RestaurantController {
  constructor(
    private readonly db: DbService,
    private readonly bom: InventoryBomService,
  ) {}

  @Get('outlets')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getOutlets(@CurrentUser() user: AuthUser, @Query('includeInactive') includeInactive?: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select id, name, code, outlet_type as "outletType", is_active as "isActive",
                fssai_number as "fssaiNumber", gstin,
                service_charge_percent as "serviceChargePercent",
                is_standalone as "isStandalone",
                contact_phone as "contactPhone",
                address,
                swiggy_rid as "swiggyRid",
                swiggy_api_key as "swiggyApiKey",
                swiggy_auto_accept as "swiggyAutoAccept",
                swiggy_default_prep_minutes as "swiggyDefaultPrepMinutes",
                zomato_resid as "zomatoResId",
                zomato_api_key as "zomatoApiKey",
                zomato_auto_accept as "zomatoAutoAccept",
                zomato_default_prep_minutes as "zomatoDefaultPrepMinutes",
                aggregator_webhook_token as "aggregatorWebhookToken"
         from restaurant_outlets
         where property_id = $1 and ($2::boolean = true or is_active = true)
         order by (case when outlet_type = 'dine_in' then 0 else 1 end), name asc`,
        [user.propertyId, includeInactive === 'true']
      );
      return res.rows;
    });
  }

  @Get('tables')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getTables(@CurrentUser() user: AuthUser, @Query('outletId') outletId?: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select t.id, t.outlet_id as "outletId", t.table_number as "tableNumber",
                t.capacity, t.status, t.section, t.is_merged as "isMerged",
                t.merged_with_table_id as "mergedWithTableId",
                t.active_kot_id as "activeKotId",
                o.name as "outletName",
                k.kot_number as "activeKotNumber",
                k.round_number as "activeRoundNumber",
                k.total_amount as "activeTotalAmount",
                k.guest_name as "activeGuestName",
                k.created_at as "activeOrderTime"
         from restaurant_tables t
         join restaurant_outlets o on o.id = t.outlet_id
         left join kot_orders k on k.id = t.active_kot_id
         where t.property_id = $1 and ($2::uuid is null or t.outlet_id = $2::uuid)
         order by t.section asc, t.table_number asc`,
        [user.propertyId, outletId || null]
      );
      return res.rows;
    });
  }

  @Get('menu')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getMenu(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const catRes = await c.query(
        `select id, name, sort_order as "sortOrder", is_active as "isActive"
         from menu_categories
         where property_id = $1 and is_active = true
         order by sort_order asc, name asc`,
        [user.propertyId]
      );

      const itemRes = await c.query(
        `select id, category_id as "categoryId", name, item_code as "itemCode",
                description, price, food_type as "foodType", sac_code as "sacCode",
                gst_rate as "gstRate", is_available as "isAvailable",
                is_out_of_stock as "isOutOfStock",
                kitchen_station as "kitchenStation",
                channel_availability as "channelAvailability"
         from menu_items
         where property_id = $1 and is_available = true
         order by item_code asc`,
        [user.propertyId]
      );

      const availabilityMap = await this.bom.getMenuAvailability(c, user.propertyId);

      return catRes.rows.map((cat: any) => ({
        ...cat,
        items: itemRes.rows
          .filter((it: any) => it.categoryId === cat.id)
          .map((it: any) => ({
            ...it,
            bomAvailability: availabilityMap[it.id] ?? null,
          })),
      }));
    });
  }

  @Post('kots/check-stock')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async previewKotStockWarnings(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      items: Array<{ menuItemId?: string | null; itemName: string; quantity: number }>;
    },
  ) {
    if (!Array.isArray(body?.items)) {
      return { hasWarnings: false, warnings: [] };
    }
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return this.bom.previewCartShortages(c, user.propertyId, body.items);
    });
  }

  @Get('kots')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getKots(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const ordersRes = await c.query(
        `select k.id, k.kot_number as "kotNumber", k.round_number as "roundNumber",
                k.order_type as "orderType", k.status, k.payment_status as "paymentStatus",
                k.subtotal, k.tax_amount as "taxAmount", k.total_amount as "totalAmount",
                k.discount_type as "discountType", k.discount_value as "discountValue",
                k.discount_amount as "discountAmount", k.service_charge_amount as "serviceChargeAmount",
                k.special_instructions as "specialInstructions",
                k.guest_name as "guestName", k.customer_phone as "customerPhone",
                k.server_name as "serverName",
                k.aggregator_brand as "aggregatorBrand",
                k.aggregator_order_id as "aggregatorOrderId",
                k.rider_name as "riderName",
                k.rider_phone as "riderPhone",
                k.rider_status as "riderStatus",
                k.preparation_time_minutes as "preparationTimeMinutes",
                k.aggregator_status as "aggregatorStatus",
                k.created_at as "createdAt", k.prepared_at as "preparedAt", k.served_at as "servedAt",
                o.name as "outletName",
                t.table_number as "tableNumber",
                t.section as "tableSection",
                r.number as "roomNumber"
         from kot_orders k
         join restaurant_outlets o on o.id = k.outlet_id
         left join restaurant_tables t on t.id = k.table_id
         left join rooms r on r.id = k.room_id
         where k.property_id = $1 and k.status not in ('settled', 'cancelled')
         order by k.created_at desc
         limit 80`,
        [user.propertyId]
      );

      if (ordersRes.rows.length === 0) return [];

      const orderIds = ordersRes.rows.map((o: any) => o.id);
      const itemsRes = await c.query(
        `select i.id, i.order_id as "orderId", i.menu_item_id as "menuItemId",
                i.item_name as "itemName", i.quantity, i.unit_price as "unitPrice",
                i.gst_rate as "gstRate", i.food_type as "foodType",
                i.special_notes as "specialNotes", i.status,
                coalesce(m.kitchen_station, 'main_kitchen') as "kitchenStation"
         from kot_order_items i
         left join menu_items m on m.id = i.menu_item_id
         where i.order_id = any($1::uuid[])`,
        [orderIds]
      );

      const splitsRes = await c.query(
        `select s.id, s.order_id as "orderId", s.split_number as "splitNumber",
                s.amount, s.payment_method as "paymentMethod", s.is_settled as "isSettled",
                s.room_number as "roomNumber", s.payment_reference as "paymentReference"
         from kot_order_splits s
         where s.order_id = any($1::uuid[])
         order by s.split_number asc`,
        [orderIds]
      );

      return ordersRes.rows.map((o: any) => ({
        ...o,
        items: itemsRes.rows.filter((i: any) => i.orderId === o.id),
        splits: splitsRes.rows.filter((s: any) => s.orderId === o.id),
      }));
    });
  }

  @Get('customers/lookup')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async lookupCustomer(@CurrentUser() user: AuthUser, @Query('phone') phone: string) {
    if (!phone) return null;
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select id, name, phone, email, dietary_preference as "dietaryPreference",
                visit_count as "visitCount", total_spend as "totalSpend", notes
         from restaurant_customers
         where phone = $1 or phone like '%' || $1
         limit 1`,
        [cleanPhone]
      );
      return res.rows[0] ?? null;
    });
  }

  @Post('kots')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async createKot(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = createKotOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: CreateKotOrderInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      let roomId: string | null = null;
      let reservationId: string | null = input.reservationId ?? null;
      if (input.roomNumber) {
        const roomRes = await c.query(
          `select r.id, res.id as active_res_id, p.full_name as guest_name
           from rooms r
           left join reservations res on res.room_id = r.id and res.status in ('reserved', 'checked_in')
           left join guests g on g.id = res.guest_id
           left join parties p on p.id = g.party_id
           where r.number = $1 limit 1`,
          [input.roomNumber]
        );
        if (roomRes.rows[0]) {
          roomId = roomRes.rows[0].id;
          if (!reservationId && roomRes.rows[0].active_res_id) {
            reservationId = roomRes.rows[0].active_res_id;
            if (!input.guestName) input.guestName = roomRes.rows[0].guest_name;
          }
        }
      }

      const countRes = await c.query(`select count(*)::int as count from kot_orders`);
      const nextNum = (countRes.rows[0]?.count ?? 0) + 101;
      const kotNumber = `KOT-${nextNum}`;

      let subtotal = 0;
      let taxAmount = 0;
      for (const item of input.items) {
        const lineSubtotal = item.quantity * Number(item.unitPrice);
        const lineTax = (lineSubtotal * (Number(item.gstRate) || 5.0)) / 100;
        subtotal += lineSubtotal;
        taxAmount += lineTax;
      }
      const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

      const orderRes = await c.query(
        `insert into kot_orders (
           tenant_id, property_id, outlet_id, table_id, reservation_id, room_id,
           kot_number, round_number, order_type, status, subtotal, tax_amount, total_amount,
           special_instructions, guest_name, customer_phone, server_name
         ) values ($1, $2, $3, $4, $5, $6, $7, 1, $8, 'pending', $9, $10, $11, $12, $13, $14, $15)
         returning id, kot_number as "kotNumber", created_at as "createdAt"`,
        [
          user.tenantId,
          user.propertyId,
          input.outletId,
          input.tableId ?? null,
          reservationId,
          roomId,
          kotNumber,
          input.orderType,
          subtotal,
          taxAmount,
          totalAmount,
          input.specialInstructions ?? null,
          input.guestName ?? (input.orderType === 'room_service' ? `Room ${input.roomNumber}` : 'Walk-in Guest'),
          input.customerPhone ?? null,
          input.serverName ?? 'Floor Captain',
        ]
      );
      const newOrder = orderRes.rows[0];

      const bomLines: Array<{ kotOrderItemId?: string; menuItemId?: string; itemName: string; quantity: number }> = [];
      for (const item of input.items) {
        const insItem = await c.query(
          `insert into kot_order_items (
             order_id, menu_item_id, item_name, quantity, unit_price, gst_rate, food_type, special_notes, status
           ) values ($1, $2, $3, $4, $5, $6, $7, $8, 'queued')
           returning id`,
          [
            newOrder.id,
            item.menuItemId,
            item.itemName,
            item.quantity,
            item.unitPrice,
            item.gstRate ?? 5.0,
            item.foodType,
            item.specialNotes ?? null,
          ]
        );
        bomLines.push({
          kotOrderItemId: insItem.rows[0]?.id,
          menuItemId: item.menuItemId,
          itemName: item.itemName,
          quantity: item.quantity,
        });
      }

      const bomRes = await this.bom.deductBomForOrderItems(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        referenceId: newOrder.kotNumber,
        department: input.orderType === 'room_service' ? 'In-Room Dining' : 'Main Kitchen',
        loggedBy: input.serverName || `Staff (${user.role})`,
        orderSourceLabel: 'KOT order',
        items: bomLines,
      });

      if (input.tableId) {
        await c.query(
          `update restaurant_tables
           set status = 'occupied', active_kot_id = $1, updated_at = now()
           where id = $2`,
          [newOrder.id, input.tableId]
        );
      }

      if (input.customerPhone && input.guestName) {
        const cleanPhone = input.customerPhone.replace(/[^0-9]/g, '');
        await c.query(
          `insert into restaurant_customers (
             tenant_id, property_id, name, phone, visit_count, total_spend
           ) values ($1, $2, $3, $4, 1, $5)
           on conflict (property_id, phone)
           do update set
             visit_count = restaurant_customers.visit_count + 1,
             total_spend = restaurant_customers.total_spend + $5,
             updated_at = now()`,
          [user.tenantId, user.propertyId, input.guestName, cleanPhone, totalAmount]
        );
      }

      return {
        id: newOrder.id,
        kotNumber: newOrder.kotNumber,
        subtotal,
        taxAmount,
        totalAmount,
        createdAt: newOrder.createdAt,
        deductedMovements: bomRes.deductedMovements,
        stockShortages: bomRes.shortages,
      };
    });
  }

  @Post('kots/:id/round')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async punchKotRound(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const parsed = punchKotRoundSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const input: PunchKotRoundInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const kotRes = await c.query(
        `select id, kot_number, round_number, subtotal, tax_amount, total_amount, table_id
         from kot_orders where id = $1`,
        [id]
      );
      const kot = kotRes.rows[0];
      if (!kot) throw new NotFoundException('KOT Order not found');

      const nextRound = (kot.round_number || 1) + 1;
      let roundSubtotal = 0;
      let roundTax = 0;

      const bomLines: Array<{ kotOrderItemId?: string; menuItemId?: string; itemName: string; quantity: number }> = [];
      for (const item of input.items) {
        const lineSubtotal = item.quantity * Number(item.unitPrice);
        const lineTax = (lineSubtotal * (Number(item.gstRate) || 5.0)) / 100;
        roundSubtotal += lineSubtotal;
        roundTax += lineTax;

        const insItem = await c.query(
          `insert into kot_order_items (
             order_id, menu_item_id, item_name, quantity, unit_price, gst_rate, food_type, special_notes, status
           ) values ($1, $2, $3, $4, $5, $6, $7, $8, 'queued')
           returning id`,
          [
            id,
            item.menuItemId,
            item.itemName,
            item.quantity,
            item.unitPrice,
            item.gstRate ?? 5.0,
            item.foodType,
            item.specialNotes ? `[Round ${nextRound}] ${item.specialNotes}` : `[Round ${nextRound}]`,
          ]
        );
        bomLines.push({
          kotOrderItemId: insItem.rows[0]?.id,
          menuItemId: item.menuItemId,
          itemName: item.itemName,
          quantity: item.quantity,
        });
      }

      const bomRes = await this.bom.deductBomForOrderItems(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        referenceId: `${kot.kot_number}-R${nextRound}`,
        department: 'Main Kitchen',
        loggedBy: input.serverName || `Staff (${user.role})`,
        orderSourceLabel: `Round ${nextRound} order`,
        items: bomLines,
      });

      const newSubtotal = Number(kot.subtotal) + roundSubtotal;
      const newTax = Number(kot.tax_amount) + roundTax;
      const newTotal = Math.round((newSubtotal + newTax) * 100) / 100;

      await c.query(
        `update kot_orders
         set round_number = $1, subtotal = $2, tax_amount = $3, total_amount = $4,
             status = 'pending', updated_at = now()
         where id = $5`,
        [nextRound, newSubtotal, newTax, newTotal, id]
      );

      return {
        id,
        kotNumber: `${kot.kot_number}-R${nextRound}`,
        roundNumber: nextRound,
        newTotalAmount: newTotal,
        addedItemsCount: input.items.length,
        deductedMovements: bomRes.deductedMovements,
        stockShortages: bomRes.shortages,
      };
    });
  }

  @Post('tables/transfer')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async transferTable(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = transferTableSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const { fromTableId, toTableId } = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const fromRes = await c.query(
        `select id, table_number, active_kot_id, status from restaurant_tables where id = $1`,
        [fromTableId]
      );
      const toRes = await c.query(
        `select id, table_number, active_kot_id, status from restaurant_tables where id = $1`,
        [toTableId]
      );

      const fromTable = fromRes.rows[0];
      const toTable = toRes.rows[0];

      if (!fromTable || !toTable) throw new NotFoundException('Table not found');
      if (!fromTable.active_kot_id) throw new BadRequestException('Source table has no active order to shift.');
      if (toTable.status === 'occupied' && toTable.active_kot_id) {
        throw new BadRequestException(`Destination Table ${toTable.table_number} is already occupied. Use Merge instead.`);
      }

      const activeKotId = fromTable.active_kot_id;

      await c.query(
        `update kot_orders set table_id = $1 where id = $2`,
        [toTableId, activeKotId]
      );

      await c.query(
        `update restaurant_tables
         set status = 'vacant', active_kot_id = null, is_merged = false, merged_with_table_id = null
         where id = $1`,
        [fromTableId]
      );

      await c.query(
        `update restaurant_tables
         set status = 'occupied', active_kot_id = $1
         where id = $2`,
        [activeKotId, toTableId]
      );

      return {
        success: true,
        message: `Successfully shifted order from Table ${fromTable.table_number} to Table ${toTable.table_number}.`,
        activeKotId,
        destinationTableNumber: toTable.table_number,
      };
    });
  }

  @Post('tables/merge')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async mergeTables(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = mergeTablesSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const { sourceTableId, targetTableId } = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const srcRes = await c.query(
        `select id, table_number, active_kot_id from restaurant_tables where id = $1`,
        [sourceTableId]
      );
      const tgtRes = await c.query(
        `select id, table_number, active_kot_id from restaurant_tables where id = $1`,
        [targetTableId]
      );

      const src = srcRes.rows[0];
      const tgt = tgtRes.rows[0];
      if (!src || !tgt) throw new NotFoundException('Table not found');

      const primaryKotId = tgt.active_kot_id || src.active_kot_id;
      if (!primaryKotId) {
        throw new BadRequestException('At least one of the tables must have an active order to merge.');
      }

      if (src.active_kot_id && tgt.active_kot_id && src.active_kot_id !== tgt.active_kot_id) {
        await c.query(
          `update kot_order_items set order_id = $1 where order_id = $2`,
          [tgt.active_kot_id, src.active_kot_id]
        );

        const totalsRes = await c.query(
          `select coalesce(sum(quantity * unit_price), 0) as subtotal,
                  coalesce(sum((quantity * unit_price * gst_rate) / 100), 0) as tax
           from kot_order_items where order_id = $1`,
          [tgt.active_kot_id]
        );
        const subtotal = Number(totalsRes.rows[0].subtotal);
        const tax = Number(totalsRes.rows[0].tax);
        const total = Math.round((subtotal + tax) * 100) / 100;

        await c.query(
          `update kot_orders set subtotal = $1, tax_amount = $2, total_amount = $3 where id = $4`,
          [subtotal, tax, total, tgt.active_kot_id]
        );

        await c.query(
          `update kot_orders set status = 'cancelled', special_instructions = 'Merged into Table ' || $1 where id = $2`,
          [tgt.table_number, src.active_kot_id]
        );
      }

      await c.query(
        `update restaurant_tables
         set status = 'occupied', active_kot_id = $1, is_merged = true, merged_with_table_id = $2
         where id = $3`,
        [primaryKotId, targetTableId, sourceTableId]
      );

      await c.query(
        `update restaurant_tables
         set status = 'occupied', active_kot_id = $1
         where id = $2`,
        [primaryKotId, targetTableId]
      );

      return {
        success: true,
        message: `Merged Table ${src.table_number} with Table ${tgt.table_number}. Active bill consolidated.`,
        consolidatedTable: tgt.table_number,
      };
    });
  }

  @Patch('kots/:id/bill-adjust')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async adjustBill(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const parsed = adjustKotBillSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const input: AdjustKotBillInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const kotRes = await c.query(
        `select id, subtotal, tax_amount from kot_orders where id = $1`,
        [id]
      );
      const kot = kotRes.rows[0];
      if (!kot) throw new NotFoundException('KOT Order not found');

      const subtotal = Number(kot.subtotal);
      const tax = Number(kot.tax_amount);

      let discountAmount = 0;
      if (input.discountType === 'percent') {
        discountAmount = Math.round(((subtotal * input.discountValue) / 100) * 100) / 100;
      } else if (input.discountType === 'flat') {
        discountAmount = Math.min(input.discountValue, subtotal);
      }

      let serviceChargeAmount = 0;
      if (input.applyServiceCharge) {
        serviceChargeAmount = Math.round(((subtotal * input.serviceChargePercent) / 100) * 100) / 100;
      }

      const netTotal = Math.max(0, Math.round((subtotal + tax + serviceChargeAmount - discountAmount) * 100) / 100);

      await c.query(
        `update kot_orders
         set discount_type = $1, discount_value = $2, discount_amount = $3,
             service_charge_amount = $4, total_amount = $5,
             customer_name = coalesce($6, customer_name),
             customer_phone = coalesce($7, customer_phone),
             updated_at = now()
         where id = $8`,
        [
          input.discountType,
          input.discountValue,
          discountAmount,
          serviceChargeAmount,
          netTotal,
          input.customerName || null,
          input.customerPhone || null,
          id,
        ]
      );

      return {
        id,
        subtotal,
        taxAmount: tax,
        discountAmount,
        serviceChargeAmount,
        netTotal,
      };
    });
  }

  @Post('kots/:id/split')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async setupSplit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const parsed = splitKotBillSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const input: SplitKotBillInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const kotRes = await c.query(`select id, total_amount from kot_orders where id = $1`, [id]);
      const kot = kotRes.rows[0];
      if (!kot) throw new NotFoundException('KOT Order not found');

      const total = Number(kot.total_amount);
      await c.query(`delete from kot_order_splits where order_id = $1`, [id]);

      const splits: any[] = [];
      if (input.splitType === 'equal') {
        const count = input.splitsCount || 2;
        const equalPart = Math.floor((total / count) * 100) / 100;
        let runningSum = 0;

        for (let i = 1; i <= count; i++) {
          const amount = i === count ? Math.round((total - runningSum) * 100) / 100 : equalPart;
          runningSum += amount;

          const res = await c.query(
            `insert into kot_order_splits (
               tenant_id, property_id, order_id, split_number, amount, payment_method, is_settled
             ) values ($1, $2, $3, $4, $5, 'cash', false)
             returning id, split_number as "splitNumber", amount, payment_method as "paymentMethod", is_settled as "isSettled"`,
            [user.tenantId, user.propertyId, id, i, amount]
          );
          splits.push(res.rows[0]);
        }
      } else if (input.splitType === 'custom' && input.splits) {
        for (const s of input.splits) {
          const res = await c.query(
            `insert into kot_order_splits (
               tenant_id, property_id, order_id, split_number, amount, payment_method,
               reservation_id, room_number, is_settled
             ) values ($1, $2, $3, $4, $5, $6, $7, $8, false)
             returning id, split_number as "splitNumber", amount, payment_method as "paymentMethod", is_settled as "isSettled"`,
            [
              user.tenantId,
              user.propertyId,
              id,
              s.splitNumber,
              s.amount,
              s.paymentMethod,
              s.reservationId || null,
              s.roomNumber || null,
            ]
          );
          splits.push(res.rows[0]);
        }
      }

      await c.query(`update kot_orders set is_split = true, payment_method = 'split' where id = $1`, [id]);

      return {
        orderId: id,
        totalAmount: total,
        splits,
      };
    });
  }

  @Post('kots/:id/splits/:splitId/settle')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async settleSplit(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('splitId') splitId: string,
    @Body() body: unknown
  ) {
    const parsed = settleKotSplitSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const input: SettleKotSplitInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const splitRes = await c.query(
        `select s.id, s.amount, s.split_number, k.kot_number, k.table_id
         from kot_order_splits s
         join kot_orders k on k.id = s.order_id
         where s.id = $1 and s.order_id = $2`,
        [splitId, id]
      );
      const split = splitRes.rows[0];
      if (!split) throw new NotFoundException('Split bill not found');

      if (input.paymentMethod === 'room_charge' && input.reservationId) {
        const folioRes = await c.query(
          `select id from reservation_folios where reservation_id = $1 and status = 'open' limit 1`,
          [input.reservationId]
        );
        let folioId = folioRes.rows[0]?.id;
        if (!folioId) {
          const newFolio = await c.query(
            `insert into reservation_folios (tenant_id, property_id, reservation_id, status)
             values ($1, $2, $3, 'open') returning id`,
            [user.tenantId, user.propertyId, input.reservationId]
          );
          folioId = newFolio.rows[0].id;
        }

        const netBase = Math.round((Number(split.amount) / 1.05) * 100) / 100;
        const tax = Math.round((Number(split.amount) - netBase) * 100) / 100;
        const halfTax = Math.round((tax / 2) * 100) / 100;
        const otherHalf = Math.round((tax - halfTax) * 100) / 100;

        await c.query(
          `insert into folio_items (
             tenant_id, property_id, folio_id, description, quantity, unit_price,
             tax_rate, line_total, tax_category_code, hsn_sac, cgst_amount, sgst_amount, igst_amount, is_interstate
           ) values ($1, $2, $3, $4, 1, $5, 5.00, $6, 'FNB_REST', '996331', $7, $8, 0, false)`,
          [
            user.tenantId,
            user.propertyId,
            folioId,
            `Restaurant Split #${split.split_number} (${split.kot_number}) - Room ${input.roomNumber || 'Guest'}`,
            netBase,
            split.amount,
            halfTax,
            otherHalf,
          ],
        );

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
      }

      await c.query(
        `update kot_order_splits
         set is_settled = true, payment_method = $1, payment_reference = $2,
             reservation_id = $3, room_number = $4, settled_at = now()
         where id = $5`,
        [
          input.paymentMethod,
          input.paymentReference || null,
          input.reservationId || null,
          input.roomNumber || null,
          splitId,
        ]
      );

      const remainingRes = await c.query(
        `select count(*)::int as remaining from kot_order_splits where order_id = $1 and is_settled = false`,
        [id]
      );
      const allDone = (remainingRes.rows[0]?.remaining ?? 0) === 0;

      if (allDone) {
        await c.query(
          `update kot_orders set status = 'settled', payment_status = 'paid_direct', settled_at = now() where id = $1`,
          [id]
        );
        if (split.table_id) {
          await c.query(
            `update restaurant_tables
             set status = 'vacant', active_kot_id = null, is_merged = false, merged_with_table_id = null
             where id = $1 or merged_with_table_id = $1`,
            [split.table_id]
          );
        }
      }

      return {
        splitId,
        isSettled: true,
        allSplitsSettled: allDone,
        message: allDone
          ? 'All splits settled! Order complete and table vacated.'
          : `Split #${split.split_number} settled successfully.`,
      };
    });
  }

  @Patch('kots/:id/status')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async updateKotStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const parsed = updateKotStatusSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const { status } = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const prevRow = (
        await c.query(
          `select id, kot_number as "kotNumber", status from kot_orders where id = $1 and property_id = $2 for update`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!prevRow) throw new NotFoundException('KOT Order not found');

      let timeUpdate = '';
      if (status === 'preparing') timeUpdate = ', prepared_at = coalesce(prepared_at, now())';
      if (status === 'ready' || status === 'served') timeUpdate = ', served_at = coalesce(served_at, now())';

      const res = await c.query(
        `update kot_orders
         set status = $1 ${timeUpdate}, updated_at = now()
         where id = $2
         returning id, kot_number as "kotNumber", status`,
        [status, id]
      );

      if (status === 'cancelled' && prevRow.status !== 'cancelled') {
        const activeItems = (
          await c.query(
            `select id, menu_item_id as "menuItemId", item_name as "itemName",
                    quantity, status as "itemStatus"
             from kot_order_items
             where order_id = $1 and coalesce(is_voided, false) = false`,
            [id],
          )
        ).rows;
        for (const it of activeItems) {
          await c.query(
            `update kot_order_items
             set is_voided = true, status = 'voided', void_reason = 'KOT order cancelled', voided_at = now()
             where id = $1`,
            [it.id],
          );
          await this.bom.handleKotItemVoidOrCancel(c, {
            tenantId: user.tenantId,
            propertyId: user.propertyId,
            kotNumber: prevRow.kotNumber,
            kotOrderItemId: it.id,
            menuItemId: it.menuItemId,
            itemName: it.itemName,
            quantity: Number(it.quantity),
            itemStatus: it.itemStatus,
            reason: 'KOT order cancelled',
            loggedBy: `Staff (${user.role})`,
          });
        }
      } else {
        const itemStatus = status === 'ready' ? 'ready' : status === 'served' ? 'served' : status === 'preparing' ? 'cooking' : 'queued';
        await c.query(`update kot_order_items set status = $1 where order_id = $2 and coalesce(is_voided, false) = false`, [itemStatus, id]);
      }

      return res.rows[0];
    });
  }

  // -------------------------------------------------------------
  // Supervised KOT Item Voiding with Audit Reason
  // -------------------------------------------------------------
  @Post('kots/items/:itemId/void')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async voidKotItem(
    @CurrentUser() user: AuthUser,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: { voidReason: string },
  ) {
    if (!body.voidReason) throw new BadRequestException('Void reason is mandatory');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const item = (
        await c.query(
          `SELECT i.id, i.order_id, i.menu_item_id AS "menuItemId", i.item_name AS "itemName",
                  i.unit_price, i.quantity, i.is_voided, i.status AS "itemStatus",
                  o.status as order_status, o.kot_number AS "kotNumber"
           FROM kot_order_items i
           JOIN kot_orders o ON o.id = i.order_id
           WHERE i.id = $1`,
          [itemId],
        )
      ).rows[0];
      if (!item) throw new NotFoundException('KOT item not found');
      if (item.is_voided) throw new BadRequestException('Item is already voided');

      // Update item
      await c.query(
        `UPDATE kot_order_items
         SET is_voided = true, status = 'voided', void_reason = $2, voided_at = now()
         WHERE id = $1`,
        [itemId, body.voidReason],
      );

      // Reverse BOM if un-cooked ('queued') or record Wastage if already cooking/ready
      const stockReversal = await this.bom.handleKotItemVoidOrCancel(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        kotNumber: item.kotNumber,
        kotOrderItemId: item.id,
        menuItemId: item.menuItemId,
        itemName: item.itemName,
        quantity: Number(item.quantity),
        itemStatus: item.itemStatus,
        reason: body.voidReason,
        loggedBy: `Staff (${user.role})`,
      });

      // Recalculate KOT subtotal and total
      const totalsRes = await c.query(
        `SELECT coalesce(sum(quantity * unit_price), 0) as subtotal,
                coalesce(sum(quantity * unit_price * (gst_rate / 100)), 0) as tax
         FROM kot_order_items
         WHERE order_id = $1 AND is_voided = false`,
        [item.order_id],
      );
      const subtotal = Number(totalsRes.rows[0].subtotal);
      const tax = Number(totalsRes.rows[0].tax);
      const total = Math.round((subtotal + tax) * 100) / 100;

      await c.query(
        `UPDATE kot_orders
         SET subtotal = $1, tax_amount = $2, total_amount = $3
         WHERE id = $4`,
        [subtotal, tax, total, item.order_id],
      );

      return { success: true, itemId, voidReason: body.voidReason, newTotal: total, stockReversal };
    });
  }

  @Post('kots/:id/charge-to-room')
  @RequirePermission(PERMISSIONS.BILLING_CHARGE_POST)
  async chargeToRoom(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const parsed = chargeKotToRoomSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ issues: parsed.error.flatten() });
    const { reservationId, roomNumber } = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const kotRes = await c.query(
        `select id, kot_number, status, payment_status, subtotal, tax_amount, total_amount, table_id, room_id
         from kot_orders
         where id = $1 and property_id = $2
         for update`,
        [id, user.propertyId]
      );
      const kot = kotRes.rows[0];
      if (!kot) throw new NotFoundException('KOT Order not found');
      if (kot.status === 'cancelled') {
        throw new BadRequestException('Cannot charge a cancelled KOT order to a room.');
      }
      if (kot.status === 'settled' || kot.payment_status === 'charged_to_room' || kot.payment_status === 'paid_direct') {
        throw new BadRequestException(`KOT ${kot.kot_number} is already ${kot.payment_status.replace(/_/g, ' ')}.`);
      }

      const folioRes = await c.query(
        `select id, status from reservation_folios
         where reservation_id = $1 and property_id = $2 limit 1 for update`,
        [reservationId, user.propertyId]
      );
      let folioId = folioRes.rows[0]?.id;
      if (folioRes.rows[0]?.status === 'void') {
        throw new BadRequestException('Cannot post charges to a void folio.');
      }
      if (!folioId) {
        const newFolio = await c.query(
          `insert into reservation_folios (tenant_id, property_id, reservation_id, status)
           values ($1, $2, $3, 'open')
           on conflict (tenant_id, reservation_id) do update set updated_at = now()
           returning id`,
          [user.tenantId, user.propertyId, reservationId]
        );
        folioId = newFolio.rows[0].id;
      }

      const description = `F&B Dining: ${kot.kot_number} (Room ${roomNumber})`;
      const taxAmt = Number(kot.tax_amount || 0);
      const halfTax = Math.round((taxAmt / 2) * 100) / 100;
      const otherHalf = Math.round((taxAmt - halfTax) * 100) / 100;

      await c.query(
        `insert into folio_items (
           tenant_id, property_id, folio_id, reservation_id, room_id, charge_type, status,
           description, quantity, unit_price, tax_rate, line_total, tax_category_code, hsn_sac,
           cgst_amount, sgst_amount, igst_amount, is_interstate
         ) values ($1, $2, $3, $4, $5, 'POS_DINING', 'posted', $6, 1, $7, 5.00, $8, 'FNB_REST', '996331', $9, $10, 0, false)`,
        [
          user.tenantId,
          user.propertyId,
          folioId,
          reservationId,
          kot.room_id ?? null,
          description,
          kot.subtotal,
          kot.total_amount,
          halfTax,
          otherHalf,
        ],
      );

      // Recalculate folio totals, open/part_paid/paid status & parent billing group status
      await recomputeFolioAndGroupStatus(c, folioId);

      await c.query(
        `update kot_orders
         set status = 'settled', payment_status = 'charged_to_room',
             payment_method = 'room_charge',
             reservation_id = $1, folio_id = $2, settled_at = now()
         where id = $3`,
        [reservationId, folioId, id]
      );

      if (kot.table_id) {
        await c.query(
          `update restaurant_tables
           set status = 'vacant', active_kot_id = null, is_merged = false, merged_with_table_id = null, updated_at = now()
           where id = $1 or merged_with_table_id = $1`,
          [kot.table_id]
        );
      }

      return {
        success: true,
        kotNumber: kot.kot_number,
        folioId,
        chargedAmount: kot.total_amount,
        message: `Successfully charged ₹${Number(kot.total_amount).toLocaleString('en-IN')} to Room ${roomNumber} Folio under SAC 996331.`,
      };
    });
  }

  @Post('kots/:id/settle-direct')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async settleDirect(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { paymentMethod?: string; customerPhone?: string; customerName?: string }
  ) {
    const paymentMethod = body?.paymentMethod || 'cash';
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const kotRes = await c.query(
        `select id, kot_number, status, payment_status, subtotal, tax_amount, total_amount, table_id, customer_phone, guest_name
         from kot_orders where id = $1 and property_id = $2 for update`,
        [id, user.propertyId]
      );
      const kot = kotRes.rows[0];
      if (!kot) throw new NotFoundException('KOT Order not found');
      if (kot.status === 'cancelled') {
        throw new BadRequestException('Cannot settle a cancelled KOT order.');
      }
      if (kot.status === 'settled' || kot.payment_status === 'paid_direct' || kot.payment_status === 'charged_to_room') {
        throw new BadRequestException(`KOT ${kot.kot_number} is already ${kot.payment_status.replace(/_/g, ' ')}.`);
      }

      await c.query(
        `update kot_orders
         set status = 'settled', payment_status = 'paid_direct', payment_method = $1, settled_at = now(),
             customer_phone = coalesce($2, customer_phone),
             guest_name = coalesce($3, guest_name)
         where id = $4`,
        [paymentMethod, body?.customerPhone || null, body?.customerName || null, id]
      );

      const kotTax = Number(kot.tax_amount || 0);
      const halfTax = Math.round((kotTax / 2) * 100) / 100;
      const otherHalf = Math.round((kotTax - halfTax) * 100) / 100;
      await postGlJournal(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        voucherPrefix: 'POS',
        sourceModule: 'RESTAURANT_POS',
        sourceReferenceId: kot.id,
        narration: `Direct Restaurant Settlement: ${kot.kot_number} (${paymentMethod})`,
        userId: user.id,
        lines: [
          { accountCode: paymentMethod === 'cash' ? '1010' : '1020', debit: Number(kot.total_amount), narration: `POS Collection (${paymentMethod})` },
          { accountCode: '4020', credit: Number(kot.subtotal), narration: `F&B Sales ${kot.kot_number}` },
          { accountCode: '2010', credit: halfTax, narration: 'Output CGST (F&B)' },
          { accountCode: '2020', credit: otherHalf, narration: 'Output SGST (F&B)' },
        ],
      });

      if (kot.table_id) {
        await c.query(
          `update restaurant_tables
           set status = 'vacant', active_kot_id = null, is_merged = false, merged_with_table_id = null, updated_at = now()
           where id = $1 or merged_with_table_id = $1`,
          [kot.table_id]
        );
      }

      const phone = body?.customerPhone || kot.customer_phone;
      const name = body?.customerName || kot.guest_name;
      if (phone && name) {
        const cleanPhone = phone.replace(/[^0-9]/g, '');
        await c.query(
          `insert into restaurant_customers (
             tenant_id, property_id, name, phone, visit_count, total_spend
           ) values ($1, $2, $3, $4, 1, $5)
           on conflict (property_id, phone)
           do update set
             visit_count = restaurant_customers.visit_count + 1,
             total_spend = restaurant_customers.total_spend + $5,
             updated_at = now()`,
          [user.tenantId, user.propertyId, name, cleanPhone, kot.total_amount]
        );
      }

      return {
        success: true,
        kotNumber: kot.kot_number,
        settledAmount: kot.total_amount,
        paymentMethod,
      };
    });
  }

  // -------------------------------------------------------------
  // Table Management Endpoints
  // -------------------------------------------------------------

  @Post('tables')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createTable(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = createRestaurantTableSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: CreateRestaurantTableInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const outletCheck = await c.query(
        `select id, name from restaurant_outlets where id = $1 and property_id = $2`,
        [input.outletId, user.propertyId]
      );
      if (outletCheck.rows.length === 0) {
        throw new NotFoundException('Selected dining outlet not found in this property');
      }

      const dupCheck = await c.query(
        `select id from restaurant_tables where outlet_id = $1 and lower(table_number) = lower($2) and property_id = $3`,
        [input.outletId, input.tableNumber, user.propertyId]
      );
      if (dupCheck.rows.length > 0) {
        throw new BadRequestException(`Table number "${input.tableNumber}" already exists in ${outletCheck.rows[0].name}`);
      }

      const res = await c.query(
        `insert into restaurant_tables (
           tenant_id, property_id, outlet_id, table_number, capacity, section, status
         ) values ($1, $2, $3, $4, $5, $6, 'vacant')
         returning id, outlet_id as "outletId", table_number as "tableNumber", capacity, status, section`,
        [user.tenantId, user.propertyId, input.outletId, input.tableNumber, input.capacity, input.section]
      );

      return {
        success: true,
        table: res.rows[0],
        message: `Table ${input.tableNumber} (${input.section}, ${input.capacity} covers) added successfully to ${outletCheck.rows[0].name}.`,
      };
    });
  }

  @Patch('tables/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateTable(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const parsed = updateRestaurantTableSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: UpdateRestaurantTableInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `select id, table_number, status, active_kot_id from restaurant_tables where id = $1 and property_id = $2`,
        [id, user.propertyId]
      );
      if (existing.rows.length === 0) throw new NotFoundException('Table not found');

      const res = await c.query(
        `update restaurant_tables
         set table_number = coalesce($1, table_number),
             capacity = coalesce($2, capacity),
             section = coalesce($3, section),
             status = coalesce($4, status),
             updated_at = now()
         where id = $5 and property_id = $6
         returning id, outlet_id as "outletId", table_number as "tableNumber", capacity, status, section`,
        [input.tableNumber ?? null, input.capacity ?? null, input.section ?? null, input.status ?? null, id, user.propertyId]
      );

      return { success: true, table: res.rows[0] };
    });
  }

  @Delete('tables/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteTable(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `select id, table_number, status, active_kot_id from restaurant_tables where id = $1 and property_id = $2`,
        [id, user.propertyId]
      );
      if (existing.rows.length === 0) throw new NotFoundException('Table not found');

      const table = existing.rows[0];
      if (table.active_kot_id || table.status !== 'vacant') {
        throw new BadRequestException(`Cannot remove table ${table.table_number} because it has an active dining session or pending KOT.`);
      }

      await c.query(`delete from restaurant_tables where id = $1 and property_id = $2`, [id, user.propertyId]);

      return {
        success: true,
        message: `Table ${table.table_number} removed successfully.`,
      };
    });
  }

  // -------------------------------------------------------------
  // Menu Category & Item Management
  // -------------------------------------------------------------

  @Post('menu/categories')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createCategory(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = createMenuCategorySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: CreateMenuCategoryInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into menu_categories (
           tenant_id, property_id, name, sort_order, is_active
         ) values ($1, $2, $3, $4, true)
         returning id, name, sort_order as "sortOrder", is_active as "isActive"`,
        [user.tenantId, user.propertyId, input.name, input.sortOrder]
      );

      return {
        success: true,
        category: res.rows[0],
        message: `Category "${input.name}" created successfully.`,
      };
    });
  }

  @Post('menu/items')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createMenuItem(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = createMenuItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: CreateMenuItemInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const catCheck = await c.query(
        `select id, name from menu_categories where id = $1 and property_id = $2`,
        [input.categoryId, user.propertyId]
      );
      if (catCheck.rows.length === 0) throw new NotFoundException('Menu category not found in this property');

      let itemCode = input.itemCode;
      if (!itemCode) {
        const countRes = await c.query(
          `select count(*)::int as count from menu_items where property_id = $1`,
          [user.propertyId]
        );
        itemCode = `DISH-${(countRes.rows[0].count + 1).toString().padStart(3, '0')}`;
      }

      const res = await c.query(
        `insert into menu_items (
           tenant_id, property_id, category_id, name, item_code, description, price, food_type, sac_code, gst_rate, kitchen_station, is_available
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)
         returning id, category_id as "categoryId", name, item_code as "itemCode",
                   description, price, food_type as "foodType", sac_code as "sacCode",
                   gst_rate as "gstRate", kitchen_station as "kitchenStation", is_available as "isAvailable"`,
        [
          user.tenantId,
          user.propertyId,
          input.categoryId,
          input.name,
          itemCode,
          input.description || null,
          input.price,
          input.foodType,
          input.sacCode || '996331',
          input.gstRate ?? 5.0,
          input.kitchenStation?.trim() || 'main_kitchen',
        ]
      );

      return {
        success: true,
        item: res.rows[0],
        message: `Dish "${input.name}" added to menu at ₹${Number(input.price).toFixed(2)}.`,
      };
    });
  }

  @Patch('menu/items/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateMenuItem(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      categoryId?: string;
      name?: string;
      itemCode?: string;
      description?: string;
      price?: number;
      foodType?: string;
      sacCode?: string;
      gstRate?: number;
      kitchenStation?: string;
      isAvailable?: boolean;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(`select id, name from menu_items where id = $1 and property_id = $2`, [id, user.propertyId])
      ).rows[0];
      if (!cur) throw new NotFoundException('Menu item not found');

      if (body.categoryId) {
        const catCheck = await c.query(
          `select id from menu_categories where id = $1 and property_id = $2`,
          [body.categoryId, user.propertyId],
        );
        if (!catCheck.rowCount) throw new NotFoundException('Menu category not found in this property');
      }

      if (body.price !== undefined && (Number.isNaN(Number(body.price)) || Number(body.price) <= 0)) {
        throw new BadRequestException('Dish price must be greater than zero.');
      }

      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body.categoryId) {
        params.push(body.categoryId);
        updates.push(`category_id = $${params.length}`);
      }
      if (body.name !== undefined && body.name.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body.itemCode !== undefined) {
        params.push(body.itemCode.trim() || null);
        updates.push(`item_code = coalesce($${params.length}, item_code)`);
      }
      if (body.description !== undefined) {
        params.push(body.description.trim() || null);
        updates.push(`description = $${params.length}`);
      }
      if (body.price !== undefined) {
        params.push(Number(body.price));
        updates.push(`price = $${params.length}`);
      }
      if (body.foodType !== undefined && ['veg', 'non_veg', 'egg'].includes(body.foodType)) {
        params.push(body.foodType);
        updates.push(`food_type = $${params.length}`);
      }
      if (body.sacCode !== undefined && body.sacCode.trim()) {
        params.push(body.sacCode.trim());
        updates.push(`sac_code = $${params.length}`);
      }
      if (body.gstRate !== undefined && Number.isFinite(Number(body.gstRate))) {
        params.push(Number(body.gstRate));
        updates.push(`gst_rate = $${params.length}`);
      }
      if (body.kitchenStation !== undefined) {
        params.push(body.kitchenStation.trim() || null);
        updates.push(`kitchen_station = coalesce($${params.length}, kitchen_station)`);
      }
      if (typeof body.isAvailable === 'boolean') {
        params.push(body.isAvailable);
        updates.push(`is_available = $${params.length}`);
      }

      if (!updates.length) throw new BadRequestException('No dish fields provided to update.');

      const res = await c.query(
        `update menu_items
         set ${updates.join(', ')}, updated_at = now()
         where id = $1 and property_id = $2
         returning id, category_id as "categoryId", name, item_code as "itemCode",
                   description, price::float8 as price, food_type as "foodType", sac_code as "sacCode",
                   gst_rate::float8 as "gstRate", kitchen_station as "kitchenStation",
                   is_available as "isAvailable", is_out_of_stock as "isOutOfStock"`,
        params,
      );

      return {
        success: true,
        item: res.rows[0],
        message: `Dish "${res.rows[0].name}" updated successfully.`,
      };
    });
  }

  @Post('menu/items/bulk-import')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async bulkImportMenuItems(
    @CurrentUser() user: AuthUser,
    @Body() body: { items: Array<{ name: string; categoryName?: string; price: number | string; foodType?: string; description?: string; itemCode?: string; gstRate?: number | string; sacCode?: string }> },
  ) {
    if (!body?.items || !Array.isArray(body.items) || body.items.length === 0) {
      throw new BadRequestException('Invalid payload. Expected a non-empty array of menu items.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // 1. Fetch categories
      const catRes = await c.query(
        `select id, lower(trim(name)) as norm_name, name from menu_categories where property_id = $1`,
        [user.propertyId]
      );
      const catMap = new Map<string, string>();
      for (const cat of catRes.rows) {
        catMap.set(cat.norm_name, cat.id);
      }

      let createdCategories = 0;
      for (const item of body.items) {
        const catName = (item.categoryName || 'General').trim();
        const norm = catName.toLowerCase();
        if (!catMap.has(norm)) {
          const insertCat = await c.query(
            `insert into menu_categories (tenant_id, property_id, name, sort_order)
             values ($1, $2, $3, (select coalesce(max(sort_order), 0) + 1 from menu_categories where property_id = $2))
             returning id`,
            [user.tenantId, user.propertyId, catName]
          );
          const newId = insertCat.rows[0].id;
          catMap.set(norm, newId);
          createdCategories++;
        }
      }

      const countRes = await c.query(
        `select count(*)::int as count from menu_items where property_id = $1`,
        [user.propertyId]
      );
      let currentItemCount = Number(countRes.rows[0]?.count ?? 0);

      const imported: any[] = [];
      for (const item of body.items) {
        const name = (item.name || '').trim();
        if (!name) continue;
        currentItemCount++;
        const catNorm = (item.categoryName || 'General').trim().toLowerCase();
        const categoryId = catMap.get(catNorm)!;
        const itemCode = item.itemCode?.trim() || `DISH-${currentItemCount.toString().padStart(3, '0')}`;
        const rawType = (item.foodType || 'veg').trim().toLowerCase();
        const foodType = rawType === 'non_veg' || rawType === 'nonveg' || rawType === 'non-veg' ? 'non_veg' : (rawType === 'egg' ? 'egg' : 'veg');
        const price = Math.max(0, Number(item.price) || 0);
        const sacCode = item.sacCode || '996331';
        const gstRate = item.gstRate != null ? Number(item.gstRate) : 5.0;

        // Check if item exists by item_code or exact name in this property
        const existCheck = await c.query(
          `select id from menu_items where property_id = $1 and (lower(name) = lower($2) or item_code = $3) limit 1`,
          [user.propertyId, name, itemCode]
        );

        let row;
        if (existCheck.rows.length > 0) {
          row = (
            await c.query(
              `update menu_items set
                 name = $1,
                 category_id = $2,
                 price = $3,
                 food_type = $4,
                 description = coalesce($5, description),
                 gst_rate = $6,
                 sac_code = $7,
                 is_available = true,
                 updated_at = now()
               where id = $8 and property_id = $9
               returning id, name, item_code as "itemCode", price, food_type as "foodType"`,
              [name, categoryId, price, foodType, item.description || null, gstRate, sacCode, existCheck.rows[0].id, user.propertyId]
            )
          ).rows[0];
        } else {
          row = (
            await c.query(
              `insert into menu_items (
                 tenant_id, property_id, category_id, name, item_code, description, price, food_type, sac_code, gst_rate, is_available
               ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
               returning id, name, item_code as "itemCode", price, food_type as "foodType"`,
              [user.tenantId, user.propertyId, categoryId, name, itemCode, item.description || null, price, foodType, sacCode, gstRate]
            )
          ).rows[0];
        }
        imported.push(row);
      }

      return {
        success: true,
        count: imported.length,
        createdCategories,
        items: imported,
        message: `Successfully imported ${imported.length} menu items (${createdCategories} new categories auto-created).`,
      };
    });
  }

  @Delete('menu/items/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteMenuItem(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `select id, name from menu_items where id = $1 and property_id = $2`,
        [id, user.propertyId]
      );
      if (existing.rows.length === 0) throw new NotFoundException('Menu item not found');

      const dishName = existing.rows[0].name;
      await c.query(`delete from menu_items where id = $1 and property_id = $2`, [id, user.propertyId]);

      return {
        success: true,
        message: `Dish "${dishName}" removed from menu successfully.`,
      };
    });
  }

  @Patch('menu/categories/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateMenuCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { name?: string; sortOrder?: number },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body?.name?.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body?.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
        params.push(Number(body.sortOrder));
        updates.push(`sort_order = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('Provide a category name or sort order to update.');
      updates.push(`updated_at = now()`);

      const res = await c.query(
        `update menu_categories set ${updates.join(', ')} where id = $1 and property_id = $2 returning id, name, sort_order as "sortOrder"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Menu category not found');
      return { success: true, category: res.rows[0], message: `Menu category "${res.rows[0].name}" updated.` };
    });
  }

  @Delete('menu/categories/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteMenuCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('targetCategoryId') targetQuery?: string,
    @Body() body?: { targetCategoryId?: string; deleteDishes?: boolean },
  ) {
    const targetCategoryId = (body?.targetCategoryId || targetQuery || '').trim();
    const allowDeleteDishes = body?.deleteDishes === true;
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `select id, name from menu_categories where id = $1 and property_id = $2 for update`,
        [id, user.propertyId],
      );
      if (existing.rows.length === 0) throw new NotFoundException('Menu category not found');

      const catName = existing.rows[0].name;
      const dishRows = (
        await c.query(`select id, name from menu_items where category_id = $1 and property_id = $2`, [
          id,
          user.propertyId,
        ])
      ).rows;

      let transferredCount = 0;
      if (dishRows.length > 0 && !allowDeleteDishes) {
        if (!targetCategoryId || targetCategoryId === id) {
          throw new BadRequestException(
            `Menu category "${catName}" has ${dishRows.length} dish(es). Transfer them to another category before deleting.`,
          );
        }
        const target = (
          await c.query(`select id, name from menu_categories where id = $1 and property_id = $2`, [
            targetCategoryId,
            user.propertyId,
          ])
        ).rows[0];
        if (!target) throw new BadRequestException('Target menu category not found.');

        const upd = await c.query(
          `update menu_items set category_id = $2, updated_at = now() where category_id = $1 and property_id = $3`,
          [id, targetCategoryId, user.propertyId],
        );
        transferredCount = upd.rowCount || 0;
      } else if (dishRows.length > 0 && allowDeleteDishes) {
        await c.query(`delete from menu_items where category_id = $1 and property_id = $2`, [id, user.propertyId]);
      }

      await c.query(`delete from menu_categories where id = $1 and property_id = $2`, [id, user.propertyId]);

      return {
        success: true,
        transferredCount,
        message:
          transferredCount > 0
            ? `Menu category "${catName}" deleted and ${transferredCount} dish(es) transferred cleanly.`
            : `Menu category "${catName}" removed successfully.`,
      };
    });
  }

  // -------------------------------------------------------------
  // Outlet Management
  // -------------------------------------------------------------

  @Post('outlets')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createOutlet(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const parsed = createRestaurantOutletSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: CreateRestaurantOutletInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into restaurant_outlets (
           tenant_id, property_id, name, code, outlet_type, service_charge_percent,
           fssai_number, gstin, is_standalone, contact_phone, address, is_active
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)
         returning id, name, code, outlet_type as "outletType", service_charge_percent as "serviceChargePercent",
                   fssai_number as "fssaiNumber", gstin, is_standalone as "isStandalone",
                   contact_phone as "contactPhone", address, is_active as "isActive"`,
        [
          user.tenantId,
          user.propertyId,
          input.name,
          input.code,
          input.outletType,
          input.serviceChargePercent,
          input.fssaiNumber || null,
          input.gstin || null,
          input.isStandalone,
          input.contactPhone || null,
          input.address || null,
        ]
      );

      return {
        success: true,
        outlet: res.rows[0],
        message: `Dining outlet "${input.name}" created successfully.`,
      };
    });
  }

  @Patch('outlets/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateOutlet(
    @CurrentUser() user: AuthUser,
    @Param('id') outletId: string,
    @Body()
    body: {
      name?: string;
      code?: string;
      outletType?: string;
      serviceChargePercent?: number;
      fssaiNumber?: string;
      gstin?: string;
      contactPhone?: string;
      address?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [outletId, user.propertyId];
      if (body?.name?.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body?.code?.trim()) {
        params.push(body.code.trim().toUpperCase());
        updates.push(`code = $${params.length}`);
      }
      if (body?.outletType) {
        params.push(body.outletType);
        updates.push(`outlet_type = $${params.length}`);
      }
      if (body?.serviceChargePercent !== undefined) {
        params.push(Number(body.serviceChargePercent) || 0);
        updates.push(`service_charge_percent = $${params.length}`);
      }
      if (body?.fssaiNumber !== undefined) {
        params.push(body.fssaiNumber?.trim() || null);
        updates.push(`fssai_number = $${params.length}`);
      }
      if (body?.gstin !== undefined) {
        params.push(body.gstin?.trim().toUpperCase() || null);
        updates.push(`gstin = $${params.length}`);
      }
      if (body?.contactPhone !== undefined) {
        params.push(body.contactPhone?.trim() || null);
        updates.push(`contact_phone = $${params.length}`);
      }
      if (body?.address !== undefined) {
        params.push(body.address?.trim() || null);
        updates.push(`address = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('No outlet fields provided to update.');
      updates.push(`updated_at = now()`);

      const res = await c.query(
        `update restaurant_outlets set ${updates.join(', ')} where id = $1 and property_id = $2
         returning id, name, code, outlet_type as "outletType", service_charge_percent as "serviceChargePercent",
                   fssai_number as "fssaiNumber", gstin, contact_phone as "contactPhone", address, is_active as "isActive"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Restaurant outlet not found.');
      return { success: true, outlet: res.rows[0], message: `Outlet "${res.rows[0].name}" updated.` };
    });
  }

  @Delete('outlets/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteOutlet(
    @CurrentUser() user: AuthUser,
    @Param('id') outletId: string,
    @Query('targetOutletId') targetQuery?: string,
    @Body() body?: { targetOutletId?: string },
  ) {
    const targetOutletId = (body?.targetOutletId || targetQuery || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `select id, name, is_active as "isActive" from restaurant_outlets where id = $1 and property_id = $2`,
        [outletId, user.propertyId]
      );
      if (existing.rows.length === 0) {
        throw new NotFoundException('Restaurant outlet not found');
      }
      const outlet = existing.rows[0];

      // Check active un-settled KOT orders
      const activeOrders = await c.query(
        `select count(*)::int as count from kot_orders where outlet_id = $1 and property_id = $2 and status in ('pending', 'preparing', 'ready', 'served')`,
        [outletId, user.propertyId]
      );
      if (activeOrders.rows[0].count > 0) {
        throw new BadRequestException(
          `Cannot remove outlet "${outlet.name}" because it currently has ${activeOrders.rows[0].count} active or in-kitchen KOT order(s). Please complete, settle, or cancel them first.`
        );
      }

      // Check occupied tables
      const activeTables = await c.query(
        `select count(*)::int as count from restaurant_tables where outlet_id = $1 and property_id = $2 and (status != 'vacant' or active_kot_id is not null)`,
        [outletId, user.propertyId]
      );
      if (activeTables.rows[0].count > 0) {
        throw new BadRequestException(
          `Cannot remove outlet "${outlet.name}" because it has ${activeTables.rows[0].count} occupied table(s). Please clear all tables first.`
        );
      }

      // Check total active outlets - prevent deleting the last active outlet
      const totalActive = await c.query(
        `select count(*)::int as count from restaurant_outlets where property_id = $1 and is_active = true`,
        [user.propertyId]
      );
      if (outlet.isActive && totalActive.rows[0].count <= 1) {
        throw new BadRequestException('Cannot remove the only active restaurant outlet for this hotel property.');
      }

      // Optional table transfer to another active outlet before removing/deactivating
      let transferredTables = 0;
      const ownedTables = await c.query(
        `select count(*)::int as count from restaurant_tables where outlet_id = $1 and property_id = $2`,
        [outletId, user.propertyId],
      );
      if (Number(ownedTables.rows[0]?.count ?? 0) > 0 && targetOutletId) {
        if (targetOutletId === outletId) {
          throw new BadRequestException('Select a different target outlet to move dining tables.');
        }
        const targetOutlet = await c.query(
          `select id from restaurant_outlets where id = $1 and property_id = $2 and is_active = true`,
          [targetOutletId, user.propertyId],
        );
        if (!targetOutlet.rowCount) {
          throw new BadRequestException('Target active outlet not found.');
        }
        const moved = await c.query(
          `update restaurant_tables set outlet_id = $2, updated_at = now() where outlet_id = $1 and property_id = $3`,
          [outletId, targetOutletId, user.propertyId],
        );
        transferredTables = moved.rowCount || 0;
      }

      // Check if there are historical orders or cashier shifts
      const histOrders = await c.query(
        `select count(*)::int as count from kot_orders where outlet_id = $1 and property_id = $2`,
        [outletId, user.propertyId]
      );
      const histShifts = await c.query(
        `select count(*)::int as count from restaurant_shifts where outlet_id = $1 and property_id = $2`,
        [outletId, user.propertyId]
      );

      if (histOrders.rows[0].count > 0 || histShifts.rows[0].count > 0) {
        // Safe soft-delete / archive to preserve statutory GST audit trail
        await c.query(
          `update restaurant_outlets set is_active = false, updated_at = now() where id = $1 and property_id = $2`,
          [outletId, user.propertyId]
        );
        return {
          success: true,
          archived: true,
          transferredCount: transferredTables,
          message:
            transferredTables > 0
              ? `Outlet "${outlet.name}" deactivated (audit logs preserved) and ${transferredTables} table(s) moved.`
              : `Outlet "${outlet.name}" has historical sales/tax records and has been deactivated/archived safely to protect statutory GST audit trails.`,
        };
      } else {
        // Clean removal
        await c.query(`delete from restaurant_tables where outlet_id = $1 and property_id = $2`, [outletId, user.propertyId]);
        await c.query(`delete from restaurant_outlets where id = $1 and property_id = $2`, [outletId, user.propertyId]);
        return {
          success: true,
          archived: false,
          transferredCount: transferredTables,
          message:
            transferredTables > 0
              ? `Outlet "${outlet.name}" removed and ${transferredTables} table(s) transferred.`
              : `Outlet "${outlet.name}" and its table configuration removed successfully.`,
        };
      }
    });
  }

  @Patch('outlets/:id/reactivate')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async reactivateOutlet(@CurrentUser() user: AuthUser, @Param('id') outletId: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `update restaurant_outlets set is_active = true, updated_at = now() where id = $1 and property_id = $2 returning id, name`,
        [outletId, user.propertyId]
      );
      if (res.rows.length === 0) throw new NotFoundException('Restaurant outlet not found');
      return {
        success: true,
        message: `Outlet "${res.rows[0].name}" reactivated successfully.`,
      };
    });
  }

  @Patch('outlets/:id/aggregator-config')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateOutletAggregatorConfig(
    @CurrentUser() user: AuthUser,
    @Param('id') outletId: string,
    @Body() body: unknown
  ) {
    const input = updateOutletAggregatorConfigSchema.parse(body);
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `update restaurant_outlets
         set swiggy_rid = coalesce($1, swiggy_rid),
             swiggy_api_key = coalesce($2, swiggy_api_key),
             swiggy_auto_accept = coalesce($3, swiggy_auto_accept),
             swiggy_default_prep_minutes = coalesce($4, swiggy_default_prep_minutes),
             zomato_resid = coalesce($5, zomato_resid),
             zomato_api_key = coalesce($6, zomato_api_key),
             zomato_auto_accept = coalesce($7, zomato_auto_accept),
             zomato_default_prep_minutes = coalesce($8, zomato_default_prep_minutes),
             updated_at = now()
         where id = $9 and property_id = $10
         returning id, name, swiggy_rid as "swiggyRid", zomato_resid as "zomatoResId",
                   swiggy_auto_accept as "swiggyAutoAccept", zomato_auto_accept as "zomatoAutoAccept",
                   swiggy_default_prep_minutes as "swiggyDefaultPrepMinutes",
                   zomato_default_prep_minutes as "zomatoDefaultPrepMinutes",
                   aggregator_webhook_token as "aggregatorWebhookToken"`,
        [
          input.swiggyRid ?? null,
          input.swiggyApiKey ?? null,
          input.swiggyAutoAccept ?? null,
          input.swiggyDefaultPrepMinutes ?? null,
          input.zomatoResId ?? null,
          input.zomatoApiKey ?? null,
          input.zomatoAutoAccept ?? null,
          input.zomatoDefaultPrepMinutes ?? null,
          outletId,
          user.propertyId,
        ]
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Restaurant outlet not found');
      }
      return { success: true, outlet: res.rows[0], message: 'Aggregator API keys and settings saved successfully.' };
    });
  }

  // -------------------------------------------------------------
  // Live Stock Availability Toggle
  // -------------------------------------------------------------

  @Patch('menu/items/:id/toggle-stock')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async toggleItemStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const parsed = toggleMenuItemStockSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: ToggleMenuItemStockInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `update menu_items
         set is_out_of_stock = $1,
             kitchen_station = coalesce($2, kitchen_station),
             updated_at = now()
         where id = $3 and property_id = $4
         returning id, name, is_out_of_stock as "isOutOfStock", kitchen_station as "kitchenStation"`,
        [input.isOutOfStock, input.kitchenStation || null, id, user.propertyId]
      );
      if (res.rows.length === 0) throw new NotFoundException('Menu item not found');

      return {
        success: true,
        item: res.rows[0],
        message: `${res.rows[0].name} marked as ${input.isOutOfStock ? 'Out of Stock' : 'In Stock'}.`,
      };
    });
  }

  // -------------------------------------------------------------
  // Online Delivery Aggregators Hub (Swiggy & Zomato)
  // -------------------------------------------------------------

  @Get('aggregators/orders')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getAggregatorOrders(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const ordersRes = await c.query(
        `select k.id, k.kot_number as "kotNumber", k.aggregator_brand as "aggregatorBrand",
                k.aggregator_order_id as "aggregatorOrderId", k.aggregator_status as "aggregatorStatus",
                k.preparation_time_minutes as "preparationTimeMinutes",
                k.rider_name as "riderName", k.rider_phone as "riderPhone", k.rider_status as "riderStatus",
                k.guest_name as "customerName", k.customer_phone as "customerPhone",
                k.subtotal, k.tax_amount as "taxAmount", k.total_amount as "totalAmount",
                k.special_instructions as "specialInstructions",
                k.created_at as "createdAt", k.status,
                o.name as "outletName"
         from kot_orders k
         join restaurant_outlets o on o.id = k.outlet_id
         where k.property_id = $1 and k.aggregator_brand in ('swiggy', 'zomato', 'direct_web')
         order by k.created_at desc
         limit 60`,
        [user.propertyId]
      );

      if (ordersRes.rows.length === 0) return [];

      const orderIds = ordersRes.rows.map((o: any) => o.id);
      const itemsRes = await c.query(
        `select i.id, i.order_id as "orderId", i.item_name as "itemName",
                i.quantity, i.unit_price as "unitPrice", i.food_type as "foodType",
                i.special_notes as "specialNotes"
         from kot_order_items i
         where i.order_id = any($1::uuid[])`,
        [orderIds]
      );

      return ordersRes.rows.map((o: any) => ({
        ...o,
        items: itemsRes.rows.filter((it: any) => it.orderId === o.id),
      }));
    });
  }

  @Patch('aggregators/orders/:id/status')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async updateAggregatorOrderStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    const parsed = updateAggregatorOrderStatusSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: UpdateAggregatorOrderStatusInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const prevRow = (
        await c.query(
          `select id, kot_number as "kotNumber", status from kot_orders where id = $1 and property_id = $2 for update`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!prevRow) throw new NotFoundException('Aggregator order not found');

      let kotStatus = 'pending';
      if (input.aggregatorStatus === 'accepted') kotStatus = 'preparing';
      if (input.aggregatorStatus === 'food_ready') kotStatus = 'ready';
      if (input.aggregatorStatus === 'dispatched') kotStatus = 'served';
      if (input.aggregatorStatus === 'cancelled') kotStatus = 'cancelled';

      const res = await c.query(
        `update kot_orders
         set property_id = $8,
             aggregator_status = $1,
             status = $2,
             preparation_time_minutes = coalesce($3, preparation_time_minutes),
             rider_name = coalesce($4, rider_name),
             rider_phone = coalesce($5, rider_phone),
             rider_status = coalesce($6, rider_status),
             prepared_at = (case when $1 in ('accepted', 'food_ready') then coalesce(prepared_at, now()) else prepared_at end),
             served_at = (case when $1 = 'dispatched' then now() else served_at end),
             updated_at = now()
         where id = $7 and property_id = $8
         returning id, kot_number as "kotNumber", aggregator_brand as "aggregatorBrand",
                   aggregator_order_id as "aggregatorOrderId", aggregator_status as "aggregatorStatus",
                   status`,
        [
          input.aggregatorStatus,
          kotStatus,
          input.preparationTimeMinutes ?? null,
          input.riderName ?? null,
          input.riderPhone ?? null,
          input.riderStatus ?? null,
          id,
          user.propertyId,
        ]
      );

      if (kotStatus === 'cancelled' && prevRow.status !== 'cancelled') {
        const items = (
          await c.query(
            `select id, menu_item_id as "menuItemId", item_name as "itemName", quantity, status as "itemStatus"
             from kot_order_items
             where order_id = $1 and coalesce(is_voided, false) = false`,
            [id],
          )
        ).rows;
        for (const it of items) {
          await c.query(
            `update kot_order_items set is_voided = true, status = 'voided', void_reason = 'Aggregator order cancelled', voided_at = now() where id = $1`,
            [it.id],
          );
          await this.bom.handleKotItemVoidOrCancel(c, {
            tenantId: user.tenantId,
            propertyId: user.propertyId,
            kotNumber: prevRow.kotNumber,
            kotOrderItemId: it.id,
            menuItemId: it.menuItemId,
            itemName: it.itemName,
            quantity: Number(it.quantity),
            itemStatus: it.itemStatus,
            reason: 'Delivery order cancelled',
            loggedBy: `Aggregator (${user.role})`,
          });
        }
      } else {
        const mappedItemStatus =
          kotStatus === 'preparing' ? 'cooking' : kotStatus === 'ready' ? 'ready' : kotStatus === 'served' ? 'served' : 'queued';
        await c.query(`update kot_order_items set status = $1 where order_id = $2 and coalesce(is_voided, false) = false`, [
          mappedItemStatus,
          id,
        ]);
      }

      return {
        success: true,
        order: res.rows[0],
        message: `Order ${res.rows[0].aggregatorOrderId || res.rows[0].kotNumber} updated to ${input.aggregatorStatus.toUpperCase()}.`,
      };
    });
  }

  @Post('aggregators/simulate')
  @RequirePermission(PERMISSIONS.RESTAURANT_ORDER)
  async simulateAggregatorOrder(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown
  ) {
    const parsed = simulateAggregatorOrderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: SimulateAggregatorOrderInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const countRes = await c.query(
        `select count(*)::int as count from kot_orders where property_id = $1`,
        [user.propertyId]
      );
      const seq = countRes.rows[0].count + 1;
      const kotNumber = `KOT-DEL-${seq.toString().padStart(4, '0')}`;
      const randomId = Math.floor(10000 + Math.random() * 90000);
      const aggregatorOrderId = `${input.brand.toUpperCase()}-${randomId}`;

      let subtotal = 0;
      for (const item of input.items) {
        subtotal += Number(item.unitPrice) * item.quantity;
      }
      const taxAmount = Math.round((subtotal * 0.05) * 100) / 100;
      const totalAmount = subtotal + taxAmount;

      const orderRes = await c.query(
        `insert into kot_orders (
           tenant_id, property_id, outlet_id, kot_number, order_type,
           aggregator_brand, aggregator_order_id, aggregator_status,
           rider_name, rider_phone, rider_status, preparation_time_minutes,
           guest_name, customer_phone, subtotal, tax_amount, total_amount,
           status, payment_status, payment_method, special_instructions
         ) values (
           $1, $2, $3, $4, 'delivery',
           $5, $6, 'incoming',
           'Rahul Sharma (Delivery Captain)', '+91 98200 88712', 'assigning', 20,
           $7, $8, $9, $10, $11,
           'pending', 'paid_direct', $5, $12
         ) returning id, kot_number as "kotNumber", aggregator_order_id as "aggregatorOrderId"`,
        [
          user.tenantId,
          user.propertyId,
          input.outletId,
          kotNumber,
          input.brand,
          aggregatorOrderId,
          input.customerName,
          input.customerPhone,
          subtotal,
          taxAmount,
          totalAmount,
          `Delivery to: ${input.deliveryAddress}`,
        ]
      );

      const orderId = orderRes.rows[0].id;
      const bomLines: Array<{ kotOrderItemId?: string; menuItemId?: string | null; itemName: string; quantity: number }> = [];
      for (const item of input.items) {
        const insItem = await c.query(
          `insert into kot_order_items (
             order_id, menu_item_id, item_name,
             quantity, unit_price, gst_rate, food_type, special_notes, status
           ) values ($1, $2, $3, $4, $5, 5.00, $6, $7, 'queued')
           returning id`,
          [
            orderId,
            item.menuItemId || null,
            item.itemName,
            item.quantity,
            item.unitPrice,
            item.foodType,
            item.specialNotes || null,
          ]
        );
        bomLines.push({
          kotOrderItemId: insItem.rows[0]?.id,
          menuItemId: item.menuItemId || null,
          itemName: item.itemName,
          quantity: item.quantity,
        });
      }

      const bomRes = await this.bom.deductBomForOrderItems(c, {
        tenantId: user.tenantId,
        propertyId: user.propertyId,
        referenceId: kotNumber,
        department: 'Delivery & Aggregators',
        loggedBy: `${input.brand.toUpperCase()} Delivery`,
        orderSourceLabel: `${input.brand.toUpperCase()} order`,
        items: bomLines,
      });

      return {
        success: true,
        orderId,
        kotNumber,
        aggregatorOrderId,
        totalAmount,
        deductedMovements: bomRes.deductedMovements,
        stockShortages: bomRes.shortages,
        message: `Incoming ${input.brand.toUpperCase()} Order ${aggregatorOrderId} (₹${totalAmount}) received! Kitchen alert triggered.`,
      };
    });
  }

  // -------------------------------------------------------------
  // Shift Management & Cashier Day-End Z-Report
  // -------------------------------------------------------------

  @Get('shifts/active')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getActiveShift(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select s.id, s.outlet_id as "outletId", s.shift_name as "shiftName",
                s.opened_by as "openedBy", s.opening_cash as "openingCash",
                s.status, s.opened_at as "openedAt",
                o.name as "outletName"
         from restaurant_shifts s
         join restaurant_outlets o on o.id = s.outlet_id
         where s.property_id = $1 and s.status = 'open'
         order by s.opened_at desc
         limit 1`,
        [user.propertyId]
      );
      return res.rows[0] ?? null;
    });
  }

  @Post('shifts/open')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async openShift(
    @CurrentUser() user: AuthUser,
    @Body() body: { outletId: string; shiftName?: string; openingCash?: number }
  ) {
    const openingCash = Number(body?.openingCash) || 0;
    const shiftName = body?.shiftName || 'Day Shift';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `select id from restaurant_shifts where property_id = $1 and outlet_id = $2 and status = 'open'`,
        [user.propertyId, body.outletId]
      );
      if (existing.rows.length > 0) {
        throw new BadRequestException('A cashier shift is already active for this outlet. Close the current shift first.');
      }

      const res = await c.query(
        `insert into restaurant_shifts (
           tenant_id, property_id, outlet_id, shift_name, opened_by, opening_cash, status
         ) values ($1, $2, $3, $4, $5, $6, 'open')
         returning id, shift_name as "shiftName", opening_cash as "openingCash", status, opened_at as "openedAt"`,
        [user.tenantId, user.propertyId, body.outletId, shiftName, user.id, openingCash]
      );

      return {
        success: true,
        shift: res.rows[0],
        message: `Cashier shift "${shiftName}" opened with ₹${openingCash} opening float.`,
      };
    });
  }

  @Post('shifts/close')
  @RequirePermission(PERMISSIONS.BILLING_PAYMENT_COLLECT)
  async closeShift(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown
  ) {
    const parsed = closeShiftSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const input: CloseShiftInput = parsed.data;

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const shiftRes = await c.query(
        `select s.id, s.outlet_id, s.opening_cash, s.opened_at, s.shift_name, o.name as outlet_name
         from restaurant_shifts s
         join restaurant_outlets o on o.id = s.outlet_id
         where s.id = $1 and s.property_id = $2 and s.status = 'open'`,
        [input.shiftId, user.propertyId]
      );
      if (shiftRes.rows.length === 0) {
        throw new NotFoundException('Active shift not found or already closed');
      }
      const shift = shiftRes.rows[0];

      // Aggregate all settled orders during this shift window
      const totalsRes = await c.query(
        `select
           count(*)::int as kots_count,
           coalesce(sum(case when payment_method = 'cash' then total_amount else 0 end), 0) as cash_total,
           coalesce(sum(case when payment_method = 'upi' then total_amount else 0 end), 0) as upi_total,
           coalesce(sum(case when payment_method = 'pos_machine' then total_amount else 0 end), 0) as card_total,
           coalesce(sum(case when payment_method = 'swiggy' then total_amount else 0 end), 0) as swiggy_total,
           coalesce(sum(case when payment_method = 'zomato' then total_amount else 0 end), 0) as zomato_total,
           coalesce(sum(case when payment_method = 'room_charge' then total_amount else 0 end), 0) as room_total,
           coalesce(sum(total_amount), 0) as net_sales
         from kot_orders
         where property_id = $1 and outlet_id = $2
           and settled_at >= $3 and status = 'settled'`,
        [user.propertyId, shift.outlet_id, shift.opened_at]
      );

      const t = totalsRes.rows[0];
      const openingCash = Number(shift.opening_cash);
      const cashSales = Number(t.cash_total);
      const expectedCash = openingCash + cashSales;
      const closingCash = Number(input.closingCash);
      const cashVariance = closingCash - expectedCash;

      await c.query(
        `update restaurant_shifts
         set status = 'closed',
             closed_by = $1,
             closed_at = now(),
             closing_cash = $2,
             expected_cash = $3,
             cash_variance = $4,
             total_upi = $5,
             total_card = $6,
             total_swiggy = $7,
             total_zomato = $8,
             total_room_charges = $9,
             total_sales = $10,
             total_kots_count = $11,
             notes = $12
         where id = $13`,
        [
          user.id,
          closingCash,
          expectedCash,
          cashVariance,
          Number(t.upi_total),
          Number(t.card_total),
          Number(t.swiggy_total),
          Number(t.zomato_total),
          Number(t.room_total),
          Number(t.net_sales),
          Number(t.kots_count),
          input.notes || null,
          input.shiftId,
        ]
      );

      return {
        success: true,
        zReport: {
          shiftId: shift.id,
          outletName: shift.outlet_name,
          shiftName: shift.shift_name,
          closedBy: user.id,
          openedAt: shift.opened_at,
          closedAt: new Date().toISOString(),
          openingCash,
          cashSales,
          closingCash,
          expectedCash,
          cashVariance,
          totalUpi: Number(t.upi_total),
          totalCard: Number(t.card_total),
          totalSwiggy: Number(t.swiggy_total),
          totalZomato: Number(t.zomato_total),
          totalRoomCharges: Number(t.room_total),
          totalSales: Number(t.net_sales),
          kotsCount: Number(t.kots_count),
        },
        message: `Shift closed. Z-Report generated with variance of ₹${cashVariance.toFixed(2)}.`,
      };
    });
  }

  @Get('inventory/raw-materials')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getRawMaterials(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select id, name, category, unit,
                current_stock::float8 as "currentStock",
                minimum_alert_stock::float8 as "minimumAlertStock",
                coalesce(par_level, minimum_alert_stock * 3, 20)::float8 as "parLevel",
                coalesce(reorder_point, minimum_alert_stock)::float8 as "reorderPoint",
                coalesce(lead_time_days, 1)::int as "leadTimeDays",
                coalesce(is_perishable, false) as "isPerishable",
                shelf_life_days as "shelfLifeDays",
                coalesce(purchase_pack_size, 1)::float8 as "purchasePackSize",
                cost_per_unit::float8 as "costPerUnit",
                (current_stock <= minimum_alert_stock) as "isLowStock",
                (current_stock <= 0) as "isOutOfStock",
                last_restocked_at as "lastRestockedAt",
                sku_code as "skuCode",
                default_vendor_name as "defaultVendorName",
                storage_location as "storageLocation"
         from raw_materials
         where property_id = $1 and is_active = true
         order by (case when current_stock <= 0 then 0 when current_stock <= minimum_alert_stock then 1 else 2 end), name asc`,
        [user.propertyId]
      );
      return res.rows;
    });
  }

  @Post('inventory/raw-materials')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createRawMaterial(
    @CurrentUser() user: AuthUser,
    @Body() body: {
      name: string;
      category?: string;
      unit?: string;
      currentStock?: number;
      minimumAlertStock?: number;
      parLevel?: number;
      reorderPoint?: number;
      leadTimeDays?: number;
      isPerishable?: boolean;
      shelfLifeDays?: number;
      purchasePackSize?: number;
      costPerUnit?: number;
      skuCode?: string;
      defaultVendorName?: string;
      storageLocation?: string;
    },
  ) {
    if (!body?.name?.trim()) throw new BadRequestException('Raw material / SKU name is required.');
    const minAlert = Number(body.minimumAlertStock ?? 5);
    const parLvl = body.parLevel !== undefined ? Number(body.parLevel) : Math.max(minAlert * 3, 10);
    const reorderPt = body.reorderPoint !== undefined ? Number(body.reorderPoint) : minAlert;
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into raw_materials (
           tenant_id, property_id, name, category, unit, current_stock, minimum_alert_stock,
           par_level, reorder_point, lead_time_days, is_perishable, shelf_life_days, purchase_pack_size,
           cost_per_unit, sku_code, default_vendor_name, storage_location, is_active
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, true)
         on conflict (property_id, name)
         do update set
           category = excluded.category,
           unit = excluded.unit,
           current_stock = excluded.current_stock,
           minimum_alert_stock = excluded.minimum_alert_stock,
           par_level = excluded.par_level,
           reorder_point = excluded.reorder_point,
           lead_time_days = excluded.lead_time_days,
           is_perishable = excluded.is_perishable,
           shelf_life_days = excluded.shelf_life_days,
           purchase_pack_size = excluded.purchase_pack_size,
           cost_per_unit = excluded.cost_per_unit,
           sku_code = coalesce(excluded.sku_code, raw_materials.sku_code),
           default_vendor_name = coalesce(excluded.default_vendor_name, raw_materials.default_vendor_name),
           storage_location = coalesce(excluded.storage_location, raw_materials.storage_location),
           is_active = true,
           updated_at = now()
         returning id, name, category, unit,
                   current_stock::float8 as "currentStock",
                   minimum_alert_stock::float8 as "minimumAlertStock",
                   par_level::float8 as "parLevel",
                   reorder_point::float8 as "reorderPoint",
                   lead_time_days as "leadTimeDays",
                   is_perishable as "isPerishable",
                   shelf_life_days as "shelfLifeDays",
                   cost_per_unit::float8 as "costPerUnit",
                   sku_code as "skuCode",
                   default_vendor_name as "defaultVendorName",
                   storage_location as "storageLocation"`,
        [
          user.tenantId,
          user.propertyId,
          body.name.trim(),
          body.category || 'Grocery',
          body.unit || 'kg',
          body.currentStock || 0,
          minAlert,
          parLvl,
          reorderPt,
          Math.max(0, Number(body.leadTimeDays ?? 1)),
          Boolean(body.isPerishable),
          body.shelfLifeDays ?? null,
          Math.max(0.01, Number(body.purchasePackSize ?? 1)),
          body.costPerUnit || 0,
          body.skuCode?.trim() || null,
          body.defaultVendorName?.trim() || null,
          body.storageLocation?.trim() || 'Main Store',
        ]
      );
      return { success: true, item: res.rows[0], message: `Store SKU "${body.name}" configured.` };
    });
  }

  @Patch('inventory/raw-materials/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateRawMaterial(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      category?: string;
      unit?: string;
      currentStock?: number;
      minimumAlertStock?: number;
      parLevel?: number;
      reorderPoint?: number;
      leadTimeDays?: number;
      isPerishable?: boolean;
      shelfLifeDays?: number | null;
      purchasePackSize?: number;
      costPerUnit?: number;
      skuCode?: string;
      defaultVendorName?: string;
      storageLocation?: string;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = ['updated_at = now()'];
      const params: any[] = [id, user.propertyId];

      if (body.name?.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body.category?.trim()) {
        params.push(body.category.trim());
        updates.push(`category = $${params.length}`);
      }
      if (body.unit?.trim()) {
        params.push(body.unit.trim());
        updates.push(`unit = $${params.length}`);
      }
      if (body.currentStock !== undefined) {
        params.push(Number(body.currentStock) || 0);
        updates.push(`current_stock = $${params.length}`);
      }
      if (body.minimumAlertStock !== undefined) {
        params.push(Number(body.minimumAlertStock) || 0);
        updates.push(`minimum_alert_stock = $${params.length}`);
      }
      if (body.parLevel !== undefined) {
        params.push(Math.max(0, Number(body.parLevel) || 0));
        updates.push(`par_level = $${params.length}`);
      }
      if (body.reorderPoint !== undefined) {
        params.push(Math.max(0, Number(body.reorderPoint) || 0));
        updates.push(`reorder_point = $${params.length}`);
      }
      if (body.leadTimeDays !== undefined) {
        params.push(Math.max(0, Math.min(90, Number(body.leadTimeDays) || 0)));
        updates.push(`lead_time_days = $${params.length}`);
      }
      if (typeof body.isPerishable === 'boolean') {
        params.push(body.isPerishable);
        updates.push(`is_perishable = $${params.length}`);
      }
      if (body.shelfLifeDays !== undefined) {
        params.push(body.shelfLifeDays !== null ? Number(body.shelfLifeDays) : null);
        updates.push(`shelf_life_days = $${params.length}`);
      }
      if (body.purchasePackSize !== undefined) {
        params.push(Math.max(0.01, Number(body.purchasePackSize) || 1));
        updates.push(`purchase_pack_size = $${params.length}`);
      }
      if (body.costPerUnit !== undefined) {
        params.push(Number(body.costPerUnit) || 0);
        updates.push(`cost_per_unit = $${params.length}`);
      }
      if (body.skuCode !== undefined) {
        params.push(body.skuCode?.trim() || null);
        updates.push(`sku_code = $${params.length}`);
      }
      if (body.defaultVendorName !== undefined) {
        params.push(body.defaultVendorName?.trim() || null);
        updates.push(`default_vendor_name = $${params.length}`);
      }
      if (body.storageLocation !== undefined) {
        params.push(body.storageLocation?.trim() || 'Main Store');
        updates.push(`storage_location = $${params.length}`);
      }

      const res = await c.query(
        `update raw_materials set ${updates.join(', ')}
         where id = $1 and property_id = $2
         returning id, name, category, unit,
                   current_stock::float8 as "currentStock",
                   minimum_alert_stock::float8 as "minimumAlertStock",
                   par_level::float8 as "parLevel",
                   reorder_point::float8 as "reorderPoint",
                   lead_time_days as "leadTimeDays",
                   is_perishable as "isPerishable",
                   shelf_life_days as "shelfLifeDays",
                   cost_per_unit::float8 as "costPerUnit",
                   sku_code as "skuCode",
                   default_vendor_name as "defaultVendorName",
                   storage_location as "storageLocation"`,
        params
      );
      if (!res.rowCount) throw new NotFoundException('Inventory material not found.');
      return { success: true, item: res.rows[0], message: `SKU "${res.rows[0].name}" updated.` };
    });
  }

  @Delete('inventory/raw-materials/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteRawMaterial(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `delete from raw_materials where id = $1 and property_id = $2 returning name`,
        [id, user.propertyId]
      );
      if (!res.rowCount) throw new NotFoundException('Inventory material not found.');
      return { success: true, message: `Material "${res.rows[0].name}" deleted from store inventory.` };
    });
  }

  @Post('inventory/raw-materials/:id/adjust')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async adjustRawMaterialStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      quantity: number;
      movementType: 'CONSUMPTION' | 'WASTAGE' | 'AUDIT_ADJUSTMENT';
      department?: string;
      notes?: string;
    },
  ) {
    const qty = Number(body?.quantity) || 0;
    if (qty <= 0) throw new BadRequestException('Adjustment quantity must be greater than zero.');
    const movementType = body.movementType || 'CONSUMPTION';

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      // 1. Fetch current stock
      const currentRes = await c.query(
        `select id, name, unit, current_stock::float8 as "currentStock", cost_per_unit::float8 as "costPerUnit"
         from raw_materials where id = $1 and property_id = $2`,
        [id, user.propertyId]
      );
      if (!currentRes.rowCount) throw new NotFoundException('Raw material not found.');
      const current = currentRes.rows[0];

      if (movementType !== 'AUDIT_ADJUSTMENT' && current.currentStock < qty) {
        throw new BadRequestException(
          `Cannot deduct ${qty} ${current.unit}. Only ${current.currentStock} ${current.unit} currently in stock.`
        );
      }

      // 2. Adjust stock (AUDIT_ADJUSTMENT can reconcile negative stock or set variance; CONSUMPTION/WASTAGE decrements)
      const updatedRes = await c.query(
        `update raw_materials
         set current_stock = current_stock - $1,
             updated_at = now()
         where id = $2 and property_id = $3
         returning id, name, unit, current_stock::float8 as "currentStock"`,
        [qty, id, user.propertyId]
      );
      const updated = updatedRes.rows[0];

      // 3. Log movement
      await c.query(
        `insert into stock_movements (
           tenant_id, property_id, raw_material_id, movement_type, quantity,
           department, logged_by, unit_cost, notes
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          user.tenantId,
          user.propertyId,
          id,
          movementType,
          qty,
          body.department || 'Main Kitchen',
          `Staff (${user.role})`,
          current.costPerUnit,
          body.notes || `${movementType} of ${qty} ${current.unit} issued to ${body.department || 'Kitchen'}`,
        ]
      );

      return {
        success: true,
        item: updated,
        message: `Deducted ${qty} ${updated.unit} of "${updated.name}" (${movementType}). Remaining stock: ${updated.currentStock} ${updated.unit}.`,
      };
    });
  }

  @Get('inventory/movements')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getStockMovements(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select sm.id, sm.raw_material_id as "rawMaterialId",
                rm.name as "materialName", rm.unit as "unit",
                sm.movement_type as "movementType",
                sm.quantity::float8 as "quantity",
                sm.unit_quantity::float8 as "unitQuantity",
                sm.conversion_note as "conversionNote",
                sm.department, sm.logged_by as "loggedBy",
                sm.unit_cost::float8 as "unitCost",
                sm.reference_id as "referenceId",
                sm.menu_item_id as "menuItemId",
                sm.notes, sm.created_at as "createdAt"
         from stock_movements sm
         join raw_materials rm on rm.id = sm.raw_material_id
         where sm.property_id = $1
         order by sm.created_at desc
         limit 200`,
        [user.propertyId]
      );
      return res.rows;
    });
  }

  // =========================================================================
  // DYNAMIC INVENTORY CATEGORIES (CRUD + TRANSFER BEFORE DELETE)
  // =========================================================================
  private async ensureDefaultInventoryCategories(c: any, tenantId: string, propertyId: string) {
    const cnt = await c.query(`select count(id)::int as count from inventory_categories where property_id = $1`, [
      propertyId,
    ]);
    if (Number(cnt.rows[0]?.count ?? 0) > 0) return;
    await c.query(
      `insert into inventory_categories (tenant_id, property_id, code, name, icon, description, is_system)
       values
         ($1, $2, 'GROCERY', 'Dry Groceries & Staples', '🌾', 'Rice, flour, pulses, cooking oils, grains and dry store essentials', false),
         ($1, $2, 'DAIRY_PERISHABLES', 'Dairy & Perishables', '🥛', 'Fresh cow milk, curd, paneer, butter, cheese, bread and eggs', false),
         ($1, $2, 'MEAT_POULTRY', 'Meat & Poultry', '🥩', 'Fresh chicken, mutton, fresh seafood and cold cuts', false),
         ($1, $2, 'SPICES_CONDIMENTS', 'Spices & Condiments', '🧂', 'Garam masala, saffron, turmeric, sauces, pastes and vinegars', false),
         ($1, $2, 'BEVERAGES_BAR', 'Beverages & Bar', '☕', 'Coffee beans, premium tea leaves, syrups, squash, mocktail concentrates', false),
         ($1, $2, 'HOUSEKEEPING_AMENITIES', 'Housekeeping & Toiletries', '🪥', 'Guest dental kits, luxury shampoos, soaps, combs and sanitary pouches', false),
         ($1, $2, 'LINEN_LAUNDRY', 'Linen & Bedding Store', '🧺', 'Bedsheets, duvet covers, pillowcases, bath mats and pool towels', false),
         ($1, $2, 'CLEANING_CHEMICALS', 'Cleaning & Sanitizers', '🧼', 'Taski R1/R2 chemicals, floor cleaners, dishwashing bars and bleaches', false)
       on conflict (property_id, code) do nothing`,
      [tenantId, propertyId],
    );
  }

  @Get('inventory/categories')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getInventoryCategories(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await this.ensureDefaultInventoryCategories(c, user.tenantId, user.propertyId);
      const res = await c.query(
        `select ic.id, ic.code, ic.name, ic.icon, ic.description,
                ic.is_system as "isSystem", ic.created_at as "createdAt",
                (select count(*)::int from raw_materials rm where rm.property_id = ic.property_id and (rm.category = ic.name or rm.category = ic.code)) as "itemsCount"
         from inventory_categories ic
         where ic.property_id = $1
         order by ic.is_system desc, ic.name asc`,
        [user.propertyId]
      );
      return res.rows;
    });
  }

  @Post('inventory/categories')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createInventoryCategory(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; code?: string; icon?: string; description?: string },
  ) {
    if (!body?.name?.trim()) throw new BadRequestException('Category name is required.');
    const code = (body.code || body.name.toUpperCase().replace(/[^A-Z0-9]/g, '_')).trim();

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `insert into inventory_categories (tenant_id, property_id, code, name, icon, description, is_system)
         values ($1, $2, $3, $4, coalesce($5, '📦'), $6, false)
         on conflict (property_id, code)
         do update set name = excluded.name, icon = excluded.icon, description = excluded.description
         returning id, code, name, icon, description, is_system as "isSystem"`,
        [user.tenantId, user.propertyId, code, body.name.trim(), body.icon?.trim() || '📦', body.description?.trim() || null]
      );
      return { success: true, category: res.rows[0], message: `Store category "${res.rows[0].name}" registered.` };
    });
  }

  @Patch('inventory/categories/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateInventoryCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { name?: string; icon?: string; description?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = (
        await c.query(`select id, code, name from inventory_categories where id = $1 and property_id = $2 for update`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!existing) throw new NotFoundException('Store category not found.');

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
      if (!updates.length) throw new BadRequestException('Provide fields to update.');

      const res = await c.query(
        `update inventory_categories set ${updates.join(', ')} where id = $1 and property_id = $2
         returning id, code, name, icon, description, is_system as "isSystem"`,
        params,
      );
      const updated = res.rows[0];

      // Keep raw_materials category label in sync if renamed
      if (body.name?.trim() && body.name.trim() !== existing.name) {
        await c.query(
          `update raw_materials set category = $3, updated_at = now()
           where property_id = $1 and (category = $2 or category = $4)`,
          [user.propertyId, existing.name, updated.name, existing.code],
        );
      }

      return { success: true, category: updated, message: `Store category "${updated.name}" updated.` };
    });
  }

  @Delete('inventory/categories/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteInventoryCategory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('targetCategoryId') targetQuery?: string,
    @Body() body?: { targetCategoryId?: string },
  ) {
    const targetCategoryId = (body?.targetCategoryId || targetQuery || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cat = (
        await c.query(`select id, code, name from inventory_categories where id = $1 and property_id = $2 for update`, [
          id,
          user.propertyId,
        ])
      ).rows[0];
      if (!cat) throw new NotFoundException('Inventory category not found.');

      const totalCats = (
        await c.query(`select count(id)::int as count from inventory_categories where property_id = $1`, [
          user.propertyId,
        ])
      ).rows[0];
      if (Number(totalCats?.count ?? 0) <= 1) {
        throw new BadRequestException('Cannot delete the only remaining store category.');
      }

      const skus = (
        await c.query(
          `select id, name from raw_materials where property_id = $1 and (category = $2 or category = $3)`,
          [user.propertyId, cat.name, cat.code],
        )
      ).rows;

      let transferredCount = 0;
      if (skus.length > 0) {
        if (!targetCategoryId || targetCategoryId === id) {
          throw new BadRequestException(
            `Store category "${cat.name}" contains ${skus.length} item(s). Transfer them to another category before deleting.`,
          );
        }
        const target = (
          await c.query(`select id, name from inventory_categories where id = $1 and property_id = $2`, [
            targetCategoryId,
            user.propertyId,
          ])
        ).rows[0];
        if (!target) throw new BadRequestException('Target store category not found.');

        const upd = await c.query(
          `update raw_materials set category = $4, updated_at = now()
           where property_id = $1 and (category = $2 or category = $3)`,
          [user.propertyId, cat.name, cat.code, target.name],
        );
        transferredCount = upd.rowCount || 0;
      }

      await c.query(`delete from inventory_categories where id = $1 and property_id = $2`, [id, user.propertyId]);
      return {
        success: true,
        transferredCount,
        message:
          transferredCount > 0
            ? `Store category "${cat.name}" deleted and ${transferredCount} SKU(s) transferred.`
            : `Store category "${cat.name}" deleted.`,
      };
    });
  }

  @Post('inventory/raw-materials/:id/restock')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async restockRawMaterial(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { quantity: number; costPerUnit?: number; notes?: string },
  ) {
    const qty = Number(body?.quantity) || 0;
    if (qty <= 0) throw new BadRequestException('Restock quantity must be greater than zero.');
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updated = (
        await c.query(
          `update raw_materials
           set current_stock = current_stock + $1,
               cost_per_unit = coalesce($2, cost_per_unit),
               last_restocked_at = now(),
               updated_at = now()
           where id = $3 and property_id = $4
           returning id, name, unit, current_stock::float8 as "currentStock"`,
          [qty, body.costPerUnit ?? null, id, user.propertyId]
        )
      ).rows[0];

      if (!updated) throw new NotFoundException('Raw material not found');

      await c.query(
        `insert into stock_movements (tenant_id, property_id, raw_material_id, movement_type, quantity, reference_id, notes)
         values ($1, $2, $3, 'RESTOCK', $4, $5, $6)`,
        [user.tenantId, user.propertyId, id, qty, 'MANUAL_RESTOCK', body.notes || `Incoming purchase restock of ${qty} ${updated.unit}`]
      );

      return {
        success: true,
        item: updated,
        message: `Restocked ${qty} ${updated.unit} of "${updated.name}". New Stock: ${updated.currentStock} ${updated.unit}.`,
      };
    });
  }

  @Get('inventory/recipes/:menuItemId')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getDishRecipe(
    @CurrentUser() user: AuthUser,
    @Param('menuItemId') menuItemId: string,
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `select r.id, r.raw_material_id as "rawMaterialId", m.name as "materialName",
                m.unit as "storageUnit",
                coalesce(r.recipe_unit, m.unit) as "recipeUnit",
                r.quantity_per_portion::float8 as "quantityPerPortion",
                m.cost_per_unit::float8 as "costPerUnit",
                m.current_stock::float8 as "currentStock"
         from dish_recipes r
         join raw_materials m on m.id = r.raw_material_id
         where r.property_id = $1 and r.menu_item_id = $2
         order by m.name asc`,
        [user.propertyId, menuItemId]
      );
      return res.rows.map((r: any) => {
        const { convertedQty } = convertToStorageUnit(r.quantityPerPortion, r.recipeUnit, r.storageUnit);
        const ingredientCost = Math.round(convertedQty * Number(r.costPerUnit || 0) * 100) / 100;
        const servablePortions = convertedQty > 0 ? Math.max(0, Math.floor(Number(r.currentStock) / convertedQty)) : null;
        return {
          ...r,
          unit: r.storageUnit,
          convertedQtyPerPortion: convertedQty,
          ingredientCost,
          servablePortions,
        };
      });
    });
  }

  @Post('inventory/recipes')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async configureDishRecipe(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      menuItemId: string;
      ingredients: Array<{ rawMaterialId: string; quantityPerPortion: number; recipeUnit?: string }>;
    },
  ) {
    if (!body?.menuItemId || !Array.isArray(body?.ingredients)) {
      throw new BadRequestException('Invalid recipe payload.');
    }
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      await c.query(
        `delete from dish_recipes where property_id = $1 and menu_item_id = $2`,
        [user.propertyId, body.menuItemId]
      );

      for (const ing of body.ingredients) {
        if (!ing.rawMaterialId || Number(ing.quantityPerPortion) <= 0) continue;
        await c.query(
          `insert into dish_recipes (tenant_id, property_id, menu_item_id, raw_material_id, quantity_per_portion, recipe_unit)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            user.tenantId,
            user.propertyId,
            body.menuItemId,
            ing.rawMaterialId,
            Number(ing.quantityPerPortion),
            ing.recipeUnit?.trim() || null,
          ]
        );
      }

      return { success: true, count: body.ingredients.length, message: 'Dish recipe BOM updated successfully.' };
    });
  }

  @Get('inventory/recipes-overview')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getRecipesCostingOverview(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dishes = (
        await c.query(
          `SELECT m.id AS "menuItemId", m.name AS "itemName", m.price::float8 AS "sellingPrice",
                  c.name AS "categoryName"
           FROM menu_items m
           LEFT JOIN menu_categories c ON c.id = m.category_id
           WHERE m.property_id = $1
           ORDER BY m.name ASC`,
          [user.propertyId],
        )
      ).rows;

      const recipeLines = (
        await c.query(
          `SELECT r.menu_item_id AS "menuItemId",
                  r.quantity_per_portion::float8 AS "quantityPerPortion",
                  coalesce(r.recipe_unit, mat.unit) AS "recipeUnit",
                  mat.unit AS "storageUnit",
                  mat.cost_per_unit::float8 AS "costPerUnit"
           FROM dish_recipes r
           JOIN raw_materials mat ON mat.id = r.raw_material_id
           WHERE r.property_id = $1`,
          [user.propertyId],
        )
      ).rows;

      const availabilityMap = await this.bom.getMenuAvailability(c, user.propertyId);

      return dishes.map((d: any) => {
        const lines = recipeLines.filter((l: any) => l.menuItemId === d.menuItemId);
        let theoreticalCost = 0;
        for (const l of lines) {
          const { convertedQty } = convertToStorageUnit(l.quantityPerPortion, l.recipeUnit, l.storageUnit);
          theoreticalCost += convertedQty * Number(l.costPerUnit || 0);
        }
        theoreticalCost = Math.round(theoreticalCost * 100) / 100;
        const grossMargin = d.sellingPrice > 0 ? ((d.sellingPrice - theoreticalCost) / d.sellingPrice) * 100 : 0;
        const avail = availabilityMap[d.menuItemId] ?? null;
        return {
          ...d,
          ingredientsCount: lines.length,
          theoreticalCost,
          grossMarginPercent: Math.round(grossMargin * 10) / 10,
          possiblePortions: avail?.possiblePortions ?? null,
          lowIngredients: avail?.lowIngredients ?? [],
        };
      });
    });
  }

  // =========================================================================
  // DETERMINISTIC NIGHTLY / WEEKLY REORDER & PURCHASE ORDERS (NO AI)
  // =========================================================================

  @Get('inventory/reorder-forecast')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async getReorderForecast(
    @CurrentUser() user: AuthUser,
    @Query('horizon') horizonQuery?: string,
  ) {
    const rawH = Number(horizonQuery);
    const horizonDays: 1 | 7 | 30 = rawH === 7 ? 7 : rawH === 30 ? 30 : 1;
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      return this.bom.buildReorderForecast(c, user.propertyId, horizonDays);
    });
  }

  @Get('inventory/purchase-orders')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async listPurchaseOrders(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const orders = (
        await c.query(
          `SELECT id, po_number AS "poNumber", vendor_name AS "vendorName",
                  horizon, status, expected_delivery_date::text AS "expectedDeliveryDate",
                  total_estimated_cost::float8 AS "totalEstimatedCost",
                  notes, created_by AS "createdBy",
                  ordered_at AS "orderedAt", received_at AS "receivedAt", created_at AS "createdAt"
           FROM purchase_orders
           WHERE property_id = $1
           ORDER BY created_at DESC
           LIMIT 50`,
          [user.propertyId],
        )
      ).rows;

      if (orders.length === 0) return [];
      const poIds = orders.map((o: any) => o.id);
      const poItems = (
        await c.query(
          `SELECT id, purchase_order_id AS "purchaseOrderId",
                  raw_material_id AS "rawMaterialId",
                  item_name_snapshot AS "itemName",
                  unit,
                  current_stock_snapshot::float8 AS "currentStockSnapshot",
                  suggested_qty::float8 AS "suggestedQty",
                  ordered_qty::float8 AS "orderedQty",
                  received_qty::float8 AS "receivedQty",
                  estimated_unit_cost::float8 AS "estimatedUnitCost",
                  actual_unit_cost::float8 AS "actualUnitCost"
           FROM purchase_order_items
           WHERE purchase_order_id = ANY($1::uuid[])
           ORDER BY item_name_snapshot ASC`,
          [poIds],
        )
      ).rows;

      return orders.map((o: any) => ({
        ...o,
        items: poItems.filter((it: any) => it.purchaseOrderId === o.id),
      }));
    });
  }

  @Post('inventory/purchase-orders')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createPurchaseOrders(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      horizon?: 'TOMORROW' | 'WEEKLY' | 'MONTHLY' | 'MANUAL';
      expectedDeliveryDate?: string;
      notes?: string;
      groupByVendor?: boolean;
      items: Array<{
        rawMaterialId: string;
        orderedQty: number;
        suggestedQty?: number;
        estimatedUnitCost?: number;
        vendorName?: string;
      }>;
    },
  ) {
    const validItems = (body?.items || []).filter((i) => i.rawMaterialId && Number(i.orderedQty) > 0);
    if (validItems.length === 0) {
      throw new BadRequestException('Select at least one SKU with an order quantity greater than zero.');
    }

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const matIds = Array.from(new Set(validItems.map((i) => i.rawMaterialId)));
      const matRows = (
        await c.query(
          `SELECT id, name, unit, current_stock::float8 AS "currentStock",
                  cost_per_unit::float8 AS "costPerUnit",
                  coalesce(default_vendor_name, 'General Market / Open Purchase') AS "vendorName"
           FROM raw_materials WHERE property_id = $1 AND id = ANY($2::uuid[])`,
          [user.propertyId, matIds],
        )
      ).rows;
      const matMap = new Map<string, any>(matRows.map((m: any) => [m.id, m]));

      // Group lines by vendor when requested (standard hospitality purchasing practice)
      const byVendor = new Map<string, any[]>();
      for (const line of validItems) {
        const mat = matMap.get(line.rawMaterialId);
        if (!mat) continue;
        const vName = body.groupByVendor === false
          ? (line.vendorName?.trim() || 'Consolidated Supplier PO')
          : (line.vendorName?.trim() || mat.vendorName || 'General Market / Open Purchase');
        if (!byVendor.has(vName)) byVendor.set(vName, []);
        byVendor.get(vName)!.push({ ...line, mat });
      }

      if (byVendor.size === 0) {
        throw new BadRequestException('No matching active store SKUs found.');
      }

      const dateCode = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const countRes = await c.query(
        `SELECT coalesce(max(nullif(regexp_replace(po_number, '.*-', ''), '')::int), 0) AS max_seq
         FROM purchase_orders WHERE property_id = $1`,
        [user.propertyId],
      );
      let seq = Number(countRes.rows[0]?.max_seq || 0);

      const createdOrders: any[] = [];
      for (const [vendorName, lines] of byVendor.entries()) {
        seq += 1;
        const poNumber = `PO-${dateCode}-${String(seq).padStart(3, '0')}`;
        const totalCost = Math.round(
          lines.reduce((s, l) => {
            const uCost = Number(l.estimatedUnitCost ?? l.mat.costPerUnit ?? 0);
            return s + Number(l.orderedQty) * uCost;
          }, 0) * 100,
        ) / 100;

        const poRes = await c.query(
          `INSERT INTO purchase_orders (
             tenant_id, property_id, po_number, vendor_name, horizon, status,
             expected_delivery_date, total_estimated_cost, notes, created_by
           ) VALUES (
             $1, $2, $3, $4, $5, 'ORDERED',
             coalesce($6::date, current_date + 1), $7, $8, $9
           ) RETURNING id, po_number AS "poNumber", vendor_name AS "vendorName",
                       expected_delivery_date::text AS "expectedDeliveryDate",
                       total_estimated_cost::float8 AS "totalEstimatedCost", status`,
          [
            user.tenantId,
            user.propertyId,
            poNumber,
            vendorName,
            body.horizon || 'TOMORROW',
            body.expectedDeliveryDate || null,
            totalCost,
            body.notes?.trim() || null,
            `Staff (${user.role})`,
          ],
        );
        const po = poRes.rows[0];

        for (const l of lines) {
          const uCost = Number(l.estimatedUnitCost ?? l.mat.costPerUnit ?? 0);
          await c.query(
            `INSERT INTO purchase_order_items (
               tenant_id, property_id, purchase_order_id, raw_material_id,
               item_name_snapshot, unit, current_stock_snapshot, suggested_qty,
               ordered_qty, received_qty, estimated_unit_cost
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10)`,
            [
              user.tenantId,
              user.propertyId,
              po.id,
              l.mat.id,
              l.mat.name,
              l.mat.unit,
              l.mat.currentStock,
              Number(l.suggestedQty ?? l.orderedQty),
              Number(l.orderedQty),
              uCost,
            ],
          );
        }
        createdOrders.push(po);
      }

      return {
        success: true,
        orders: createdOrders,
        message: `Generated ${createdOrders.length} vendor Purchase Order(s) ready for delivery.`,
      };
    });
  }

  @Post('inventory/purchase-orders/:id/receive')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async receivePurchaseOrder(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body?: {
      invoiceRef?: string;
      notes?: string;
      recordExpense?: boolean;
      paymentMode?: 'CASH_DRAWER' | 'UPI' | 'BANK_TRANSFER' | 'COMPANY_CARD';
      items?: Array<{ itemId: string; receiveQty: number; actualUnitCost?: number }>;
    },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const po = (
        await c.query(
          `SELECT id, po_number AS "poNumber", vendor_name AS "vendorName", status
           FROM purchase_orders WHERE id = $1 AND property_id = $2 FOR UPDATE`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!po) throw new NotFoundException('Purchase order not found.');
      if (po.status === 'CANCELLED' || po.status === 'RECEIVED') {
        throw new BadRequestException(`Purchase order ${po.poNumber} is already ${po.status}.`);
      }

      const poItems = (
        await c.query(
          `SELECT id, raw_material_id AS "rawMaterialId", item_name_snapshot AS "itemName",
                  unit, ordered_qty::float8 AS "orderedQty", received_qty::float8 AS "receivedQty",
                  estimated_unit_cost::float8 AS "estimatedUnitCost"
           FROM purchase_order_items WHERE purchase_order_id = $1 FOR UPDATE`,
          [id],
        )
      ).rows;

      const overrides = new Map<string, { receiveQty: number; actualUnitCost?: number }>(
        (body?.items || []).map((x) => [x.itemId, x]),
      );

      let totalSpend = 0;
      let receivedLines = 0;

      for (const it of poItems) {
        const remainingToReceive = Math.max(0, Number(it.orderedQty) - Number(it.receivedQty));
        const ov = overrides.get(it.id);
        const qtyNow = ov !== undefined ? Math.max(0, Number(ov.receiveQty)) : remainingToReceive;
        if (qtyNow <= 0) continue;

        const unitCostNow = Number(ov?.actualUnitCost ?? it.estimatedUnitCost ?? 0);
        totalSpend += qtyNow * unitCostNow;
        receivedLines += 1;

        await c.query(
          `UPDATE raw_materials
           SET current_stock = current_stock + $1,
               cost_per_unit = CASE WHEN $2 > 0 THEN $2 ELSE cost_per_unit END,
               last_restocked_at = now(),
               updated_at = now()
           WHERE id = $3 AND property_id = $4`,
          [qtyNow, unitCostNow, it.rawMaterialId, user.propertyId],
        );

        await c.query(
          `UPDATE purchase_order_items
           SET received_qty = received_qty + $1,
               actual_unit_cost = coalesce($2, actual_unit_cost)
           WHERE id = $3`,
          [qtyNow, unitCostNow > 0 ? unitCostNow : null, it.id],
        );

        await c.query(
          `INSERT INTO stock_movements (
             tenant_id, property_id, raw_material_id, movement_type, quantity,
             department, logged_by, unit_cost, reference_id, notes
           ) VALUES ($1, $2, $3, 'RESTOCK', $4, 'Main Store', $5, $6, $7, $8)`,
          [
            user.tenantId,
            user.propertyId,
            it.rawMaterialId,
            qtyNow,
            `Staff (${user.role})`,
            unitCostNow,
            po.poNumber,
            [
              `GRN against ${po.poNumber} (${po.vendorName})`,
              body?.invoiceRef ? `Inv: ${body.invoiceRef}` : '',
              body?.notes || '',
            ]
              .filter(Boolean)
              .join(' | '),
          ],
        );
      }

      if (receivedLines === 0) {
        throw new BadRequestException('No quantities left to receive on this Purchase Order.');
      }

      // Check whether all items are now fully received
      const postCheck = (
        await c.query(
          `SELECT count(*) FILTER (WHERE received_qty < ordered_qty)::int AS remaining
           FROM purchase_order_items WHERE purchase_order_id = $1`,
          [id],
        )
      ).rows[0];
      const nextStatus = Number(postCheck?.remaining || 0) === 0 ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

      await c.query(
        `UPDATE purchase_orders
         SET status = $1,
             received_at = CASE WHEN $1 = 'RECEIVED' THEN now() ELSE received_at END,
             updated_at = now()
         WHERE id = $2`,
        [nextStatus, id],
      );

      totalSpend = Math.round(totalSpend * 100) / 100;
      if (body?.recordExpense && totalSpend > 0) {
        const payMode = body.paymentMode || 'BANK_TRANSFER';
        const voucherNum = `GRN-${po.poNumber.replace('PO-', '')}`;
        await c.query(
          `INSERT INTO hotel_expenses (
             tenant_id, property_id, voucher_number, category, amount, payment_mode,
             paid_to, invoice_ref, notes, logged_by, expense_date
           ) VALUES ($1, $2, $3, 'KITCHEN_PERISHABLES', $4, $5, $6, $7, $8, $9, current_date)`,
          [
            user.tenantId,
            user.propertyId,
            voucherNum,
            totalSpend,
            payMode,
            po.vendorName,
            body?.invoiceRef?.trim() || po.poNumber,
            `Auto-logged from Purchase Order GRN ${po.poNumber}`,
            `Staff (${user.role})`,
          ],
        );
        await postGlJournal(c, {
          tenantId: user.tenantId,
          propertyId: user.propertyId,
          voucherPrefix: 'GRN',
          sourceModule: 'INVENTORY_GRN',
          sourceReferenceId: po.id,
          narration: `Inventory GRN Receipt ${po.poNumber} (${po.vendorName})`,
          userId: user.id,
          lines: [
            { accountCode: '1050', debit: totalSpend, narration: `Stores & Kitchen Raw Materials Received (${po.poNumber})` },
            { accountCode: payMode === 'CASH_DRAWER' ? '1010' : '1020', credit: totalSpend, narration: `Paid to ${po.vendorName} (${payMode})` },
          ],
        });
      }

      return {
        success: true,
        poNumber: po.poNumber,
        status: nextStatus,
        totalSpend,
        message: `GRN recorded for ${po.poNumber}: ${receivedLines} SKU(s) added to live store stock.`,
      };
    });
  }

  @Patch('inventory/purchase-orders/:id/cancel')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async cancelPurchaseOrder(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const res = await c.query(
        `UPDATE purchase_orders SET status = 'CANCELLED', updated_at = now()
         WHERE id = $1 AND property_id = $2 AND status IN ('DRAFT', 'ORDERED')
         RETURNING po_number AS "poNumber"`,
        [id, user.propertyId],
      );
      if (!res.rowCount) {
        throw new BadRequestException('Only open/draft Purchase Orders can be cancelled.');
      }
      return { success: true, message: `Purchase Order ${res.rows[0].poNumber} cancelled.` };
    });
  }

  // -------------------------------------------------------------
  // Dynamic Kitchen Stations CRUD
  // -------------------------------------------------------------

  @Get('kitchen-stations')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async listKitchenStations(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `SELECT count(*)::int AS count FROM kitchen_stations WHERE property_id = $1`,
        [user.propertyId],
      );
      if (Number(existing.rows[0]?.count ?? 0) === 0) {
        await c.query(
          `INSERT INTO kitchen_stations (tenant_id, property_id, code, name, icon, sort_order)
           VALUES
             ($1, $2, 'main_kitchen', 'Main Kitchen & Curry', '🍳', 1),
             ($1, $2, 'tandoor', 'Tandoor & Clay Oven', '🔥', 2),
             ($1, $2, 'bar', 'Bar & Beverages', '🍸', 3),
             ($1, $2, 'pantry', 'Pantry & Cold Kitchen', '🥗', 4),
             ($1, $2, 'bakery', 'Bakery & Desserts', '🥖', 5)
           ON CONFLICT (property_id, code) DO NOTHING`,
          [user.tenantId, user.propertyId],
        );
      }

      return (
        await c.query(
          `SELECT ks.id, ks.code, ks.name, ks.icon, ks.printer_name AS "printerName",
                  ks.sort_order AS "sortOrder", ks.is_active AS "isActive",
                  (SELECT count(*)::int FROM menu_items m WHERE m.property_id = $1 AND m.kitchen_station = ks.code) AS "dishCount"
           FROM kitchen_stations ks
           WHERE ks.property_id = $1
           ORDER BY ks.sort_order ASC, ks.name ASC`,
          [user.propertyId],
        )
      ).rows;
    });
  }

  @Post('kitchen-stations')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createKitchenStation(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; code?: string; icon?: string; printerName?: string; sortOrder?: number },
  ) {
    const name = (body?.name || '').trim();
    if (!name) throw new BadRequestException('Kitchen station name is required.');
    const rawCode = (body?.code || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!rawCode) throw new BadRequestException('Provide a valid station name or code.');

    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dup = await c.query(
        `SELECT 1 FROM kitchen_stations WHERE property_id = $1 AND (code = $2 OR lower(name) = lower($3))`,
        [user.propertyId, rawCode, name],
      );
      if (dup.rowCount) {
        throw new BadRequestException(`Kitchen station "${name}" (${rawCode}) already exists.`);
      }

      const row = (
        await c.query(
          `INSERT INTO kitchen_stations (tenant_id, property_id, code, name, icon, printer_name, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, coalesce($7, (SELECT coalesce(max(sort_order), 0) + 1 FROM kitchen_stations WHERE property_id = $2)))
           RETURNING id, code, name, icon, printer_name AS "printerName", sort_order AS "sortOrder", is_active AS "isActive"`,
          [user.tenantId, user.propertyId, rawCode, name, (body.icon || '🍳').trim() || '🍳', body.printerName?.trim() || null, body.sortOrder ?? null],
        )
      ).rows[0];
      return { success: true, station: { ...row, dishCount: 0 }, message: `Kitchen station "${row.name}" created.` };
    });
  }

  @Patch('kitchen-stations/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateKitchenStation(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { name?: string; icon?: string; printerName?: string; sortOrder?: number; isActive?: boolean },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const updates: string[] = [];
      const params: any[] = [id, user.propertyId];
      if (body?.name !== undefined && body.name.trim()) {
        params.push(body.name.trim());
        updates.push(`name = $${params.length}`);
      }
      if (body?.icon !== undefined && body.icon.trim()) {
        params.push(body.icon.trim());
        updates.push(`icon = $${params.length}`);
      }
      if (body?.printerName !== undefined) {
        params.push(body.printerName.trim() || null);
        updates.push(`printer_name = $${params.length}`);
      }
      if (body?.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
        params.push(Math.round(Number(body.sortOrder)));
        updates.push(`sort_order = $${params.length}`);
      }
      if (typeof body?.isActive === 'boolean') {
        params.push(body.isActive);
        updates.push(`is_active = $${params.length}`);
      }
      if (!updates.length) throw new BadRequestException('No kitchen station fields provided.');

      const res = await c.query(
        `UPDATE kitchen_stations
         SET ${updates.join(', ')}, updated_at = now()
         WHERE id = $1 AND property_id = $2
         RETURNING id, code, name, icon, printer_name AS "printerName", sort_order AS "sortOrder", is_active AS "isActive"`,
        params,
      );
      if (!res.rowCount) throw new NotFoundException('Kitchen station not found.');
      return { success: true, station: res.rows[0], message: `Kitchen station "${res.rows[0].name}" updated.` };
    });
  }

  @Delete('kitchen-stations/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteKitchenStation(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body?: { targetStationCode?: string },
    @Query('targetStationCode') queryTarget?: string,
  ) {
    const targetCode = (body?.targetStationCode || queryTarget || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const station = (
        await c.query(
          `SELECT id, code, name FROM kitchen_stations WHERE id = $1 AND property_id = $2 FOR UPDATE`,
          [id, user.propertyId],
        )
      ).rows[0];
      if (!station) throw new NotFoundException('Kitchen station not found.');

      const countRes = await c.query(
        `SELECT count(*)::int AS count FROM kitchen_stations WHERE property_id = $1`,
        [user.propertyId],
      );
      if (Number(countRes.rows[0]?.count ?? 0) <= 1) {
        throw new BadRequestException('Cannot delete the only remaining kitchen station.');
      }

      const dishCount = Number(
        (await c.query(`SELECT count(*)::int AS count FROM menu_items WHERE property_id = $1 AND kitchen_station = $2`, [user.propertyId, station.code])).rows[0]?.count ?? 0,
      );

      let transferredCount = 0;
      if (dishCount > 0) {
        if (!targetCode || targetCode === station.code) {
          throw new BadRequestException(
            `${dishCount} dish(es) route to "${station.name}". Select another station to transfer them first.`,
          );
        }
        const target = (
          await c.query(`SELECT code, name FROM kitchen_stations WHERE property_id = $1 AND code = $2`, [user.propertyId, targetCode])
        ).rows[0];
        if (!target) throw new BadRequestException('Selected target kitchen station not found.');

        const upd = await c.query(
          `UPDATE menu_items SET kitchen_station = $2, updated_at = now() WHERE property_id = $1 AND kitchen_station = $3`,
          [user.propertyId, targetCode, station.code],
        );
        transferredCount = upd.rowCount || 0;
      }

      await c.query(`DELETE FROM kitchen_stations WHERE id = $1 AND property_id = $2`, [id, user.propertyId]);
      return {
        success: true,
        transferredCount,
        message:
          transferredCount > 0
            ? `Station "${station.name}" deleted and ${transferredCount} dish(es) moved cleanly.`
            : `Station "${station.name}" deleted.`,
      };
    });
  }

  // -------------------------------------------------------------
  // Persistent Dining Floor Zones CRUD
  // -------------------------------------------------------------

  @Get('zones')
  @RequirePermission(PERMISSIONS.RESTAURANT_VIEW)
  async listDiningZones(@CurrentUser() user: AuthUser) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const existing = await c.query(
        `SELECT count(*)::int AS count FROM dining_zones WHERE property_id = $1`,
        [user.propertyId],
      );
      if (Number(existing.rows[0]?.count ?? 0) === 0) {
        await c.query(
          `INSERT INTO dining_zones (tenant_id, property_id, name, icon, sort_order)
           SELECT DISTINCT $1, $2, coalesce(nullif(trim(section), ''), 'Main AC Hall'), '🪑', 0
           FROM restaurant_tables WHERE property_id = $2
           ON CONFLICT (property_id, name) DO NOTHING`,
          [user.tenantId, user.propertyId],
        );
        await c.query(
          `INSERT INTO dining_zones (tenant_id, property_id, name, icon, sort_order)
           VALUES ($1, $2, 'Main AC Hall', '🪑', 1)
           ON CONFLICT (property_id, name) DO NOTHING`,
          [user.tenantId, user.propertyId],
        );
      }

      return (
        await c.query(
          `SELECT z.id, z.name, z.icon, z.sort_order AS "sortOrder",
                  (SELECT count(*)::int FROM restaurant_tables t WHERE t.property_id = $1 AND coalesce(nullif(trim(t.section), ''), 'Main AC Hall') = z.name) AS "tableCount"
           FROM dining_zones z
           WHERE z.property_id = $1
           ORDER BY z.sort_order ASC, z.name ASC`,
          [user.propertyId],
        )
      ).rows;
    });
  }

  @Post('zones')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async createDiningZone(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; icon?: string },
  ) {
    const name = (body?.name || '').trim();
    if (!name) throw new BadRequestException('Dining zone name is required.');
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const dup = await c.query(
        `SELECT 1 FROM dining_zones WHERE property_id = $1 AND lower(name) = lower($2)`,
        [user.propertyId, name],
      );
      if (dup.rowCount) throw new BadRequestException(`Floor zone "${name}" already exists.`);

      const row = (
        await c.query(
          `INSERT INTO dining_zones (tenant_id, property_id, name, icon, sort_order)
           VALUES ($1, $2, $3, $4, (SELECT coalesce(max(sort_order), 0) + 1 FROM dining_zones WHERE property_id = $2))
           RETURNING id, name, icon, sort_order AS "sortOrder"`,
          [user.tenantId, user.propertyId, name, (body.icon || '🪑').trim() || '🪑'],
        )
      ).rows[0];
      return { success: true, zone: { ...row, tableCount: 0 }, message: `Dining zone "${name}" created.` };
    });
  }

  @Patch('zones/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async updateDiningZone(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { name?: string; icon?: string },
  ) {
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const cur = (
        await c.query(`SELECT id, name FROM dining_zones WHERE id = $1 AND property_id = $2 FOR UPDATE`, [id, user.propertyId])
      ).rows[0];
      if (!cur) throw new NotFoundException('Dining zone not found.');

      const nextName = body?.name?.trim() || cur.name;
      if (nextName !== cur.name) {
        const dup = await c.query(
          `SELECT 1 FROM dining_zones WHERE property_id = $1 AND lower(name) = lower($2) AND id <> $3`,
          [user.propertyId, nextName, id],
        );
        if (dup.rowCount) throw new BadRequestException(`Zone "${nextName}" already exists.`);
      }

      const row = (
        await c.query(
          `UPDATE dining_zones
           SET name = $3,
               icon = coalesce($4, icon),
               updated_at = now()
           WHERE id = $1 AND property_id = $2
           RETURNING id, name, icon, sort_order AS "sortOrder"`,
          [id, user.propertyId, nextName, body?.icon?.trim() || null],
        )
      ).rows[0];

      if (nextName !== cur.name) {
        await c.query(
          `UPDATE restaurant_tables SET section = $2 WHERE property_id = $1 AND coalesce(nullif(trim(section), ''), 'Main AC Hall') = $3`,
          [user.propertyId, nextName, cur.name],
        );
      }

      return { success: true, zone: row, message: `Zone renamed to "${row.name}".` };
    });
  }

  @Delete('zones/:id')
  @RequirePermission(PERMISSIONS.RESTAURANT_MANAGE)
  async deleteDiningZone(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body?: { targetZoneName?: string },
    @Query('targetZoneName') queryTarget?: string,
  ) {
    const targetZoneName = (body?.targetZoneName || queryTarget || '').trim();
    return this.db.withTenant(user.tenantId, user.propertyId, async (c) => {
      const zone = (
        await c.query(`SELECT id, name FROM dining_zones WHERE id = $1 AND property_id = $2 FOR UPDATE`, [id, user.propertyId])
      ).rows[0];
      if (!zone) throw new NotFoundException('Dining zone not found.');

      const countRes = await c.query(`SELECT count(*)::int AS count FROM dining_zones WHERE property_id = $1`, [user.propertyId]);
      if (Number(countRes.rows[0]?.count ?? 0) <= 1) {
        throw new BadRequestException('Cannot delete the only remaining dining floor zone.');
      }

      const tableCount = Number(
        (await c.query(
          `SELECT count(*)::int AS count FROM restaurant_tables WHERE property_id = $1 AND coalesce(nullif(trim(section), ''), 'Main AC Hall') = $2`,
          [user.propertyId, zone.name],
        )).rows[0]?.count ?? 0,
      );

      let transferredCount = 0;
      if (tableCount > 0) {
        if (!targetZoneName || targetZoneName === zone.name) {
          throw new BadRequestException(
            `${tableCount} table(s) belong to "${zone.name}". Select another floor zone to move them first.`,
          );
        }
        const upd = await c.query(
          `UPDATE restaurant_tables SET section = $2 WHERE property_id = $1 AND coalesce(nullif(trim(section), ''), 'Main AC Hall') = $3`,
          [user.propertyId, targetZoneName, zone.name],
        );
        transferredCount = upd.rowCount || 0;
      }

      await c.query(`DELETE FROM dining_zones WHERE id = $1 AND property_id = $2`, [id, user.propertyId]);
      return {
        success: true,
        transferredCount,
        message:
          transferredCount > 0
            ? `Floor zone "${zone.name}" removed and ${transferredCount} table(s) moved to "${targetZoneName}".`
            : `Floor zone "${zone.name}" removed.`,
      };
    });
  }
}
