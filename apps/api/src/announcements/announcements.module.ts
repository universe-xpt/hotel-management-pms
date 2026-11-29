import { Module } from '@nestjs/common';
import { DbModule } from '../db/db.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { AnnouncementsController } from './announcements.controller';

@Module({
  imports: [DbModule, EntitlementsModule],
  controllers: [AnnouncementsController],
  exports: [],
})
export class AnnouncementsModule {}
