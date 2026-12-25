import { Module } from '@nestjs/common';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import { InvoiceSequenceService } from './invoice-sequence.service';
import { BillingController } from './billing.controller';
import { ChannelManagerController, PublicChannelWebhooksController } from './channel-manager.controller';
import { ComplianceController } from './compliance.controller';
import { DashboardController } from './dashboard.controller';
import { GuestsController } from './guests.controller';
import { GuestDocumentsController } from './guest-documents.controller';
import { NightAuditController } from './night-audit.controller';
import { ReservationsController } from './reservations.controller';
import { RoomsController } from './rooms.controller';
import { RoomCalendarController } from './room-calendar.controller';
import { MarketingController } from './marketing.controller';
import { IncomeController } from './income.controller';
import { PublicBookingController } from './public-booking.controller';
import { PosController } from './pos.controller';
import { RestaurantController } from './restaurant.controller';
import { KeycardsController } from './keycards.controller';
import { ExpensesController } from './expenses.controller';
import { BanquetsController } from './banquets.controller';
import { AccountingController } from './accounting.controller';
import { GroupsBillingController } from './groups-billing.controller';
import { PaymentEventsService } from './payment-events.service';
import { PaymentWebhooksController } from './payment-webhooks.controller';
import { HotelConfigController } from './hotel-config.controller';
import { InventoryBomService } from './inventory-bom.service';

@Module({
  imports: [EntitlementsModule],
  controllers: [
    RoomsController,
    GuestsController,
    GuestDocumentsController,
    ReservationsController,
    DashboardController,
    BillingController,
    NightAuditController,
    ComplianceController,
    RoomCalendarController,
    ChannelManagerController,
    PublicChannelWebhooksController,
    MarketingController,
    IncomeController,
    PublicBookingController,
    PosController,
    RestaurantController,
    KeycardsController,
    ExpensesController,
    BanquetsController,
    AccountingController,
    GroupsBillingController,
    PaymentWebhooksController,
    HotelConfigController,
  ],
  providers: [CustomFieldsService, InvoiceSequenceService, PaymentEventsService, InventoryBomService],
  exports: [InvoiceSequenceService, PaymentEventsService, InventoryBomService],
})
export class HotelModule {}
